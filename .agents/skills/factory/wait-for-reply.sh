#!/usr/bin/env bash
# Waits until the owner has answered a factory question, then prints the answers.
# The bot asks and the factory never comments on issues, so the owner's comments are answers.
# Use --once to look a single time. It fails when GitHub cannot be read.
set -uo pipefail

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner) || exit 1
export OWNER=${repo%%/*}

comments='query($owner: String!, $name: String!, $issue: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $issue) {
    comments(last: 100) { nodes { fullDatabaseId createdViaEmail body author { login } } } } } }'

# What the owner wrote after the last question. An emailed reply ends with the quoted question, below
# a line such as "On <date>, github-actions[bot] wrote:" in any language, which can wrap once. Remove
# that, and a signature below the standard "-- " line. When in doubt, keep the whole comment.
# Tested in tests/factory/.
answers='
  def cut_quote(sender_end):
    sub("(^|\n)[^\n]*github-actions\\[bot\\]" + sender_end + "[ \n]*(\n>[^\n]*|\n *)+$"; "");
  def cut_signature: sub("(^|\n)-- \n(.|\n)*$"; "");
  def tidy: sub("\\s+$"; "");
  def emailed:
    gsub("\r"; "") as $whole
    | ($whole | cut_quote("[^\n]*:") | cut_quote("([^\n]*[^: \n])? *\n[^>\n][^\n]*:")) as $top
    | ($top | cut_signature | tidy) as $answer
    | if $answer == "" or ($top | test("(^|\n)-- \n(.*\n)*>")) then " (emailed)\n" + $whole
      elif $answer == ($top | tidy) then " (emailed)\n" + $answer
      else " (emailed, signature cut)\n" + $answer end;
  .data.repository.issue.comments.nodes
  | (map(.author.login == "github-actions" and (.body | contains("<!-- factory:question -->")))
    | rindex(true)) as $asked
  | if $asked == null then empty
    else .[$asked + 1:][] | select(.author.login == env.OWNER)
      | .createdViaEmail as $email
      | "=== Answer on issue #\(env.ISSUE), comment \(.fullDatabaseId)"
        + (.body | if $email then emailed else "\n" + . end) end'

failures=0
while [ "$failures" -lt 30 ]; do
  failed=
  found=
  if issues=$(gh issue list --label needs-human --limit 100 --json number --jq '.[].number'); then
    [ -z "$issues" ] && echo "No questions are waiting." && exit 0
    for issue in $issues; do
      if answer=$(ISSUE=$issue gh api graphql -f owner="$OWNER" -f name="${repo#*/}" \
        -F issue="$issue" -f query="$comments" --jq "$answers"); then
        [ -n "$answer" ] && found=yes && printf '%s\n' "$answer"
      else
        failed=yes
        echo "Could not read the comments on issue #$issue." >&2
      fi
    done
    [ -n "$found" ] && exit 0
  else
    failed=yes
  fi
  if [ "${1:-}" = --once ]; then
    [ -n "$failed" ] && echo "GitHub could not be read, so there may be an answer." >&2 && exit 1
    echo "No answer yet." && exit 0
  fi
  if [ -n "$failed" ]; then failures=$((failures + 1)); else failures=0; fi
  sleep 120
done
echo "GitHub could not be read for an hour." >&2
exit 1
