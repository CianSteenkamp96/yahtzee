package app.dice.updates;

import java.util.Collections;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the folders cannot tell. Without it the highest version that was ready still runs, so damage does no harm.
 *
 * @param running  the version on trial that is on the screen now, or 0
 * @param waiting  the last version on trial that was not ready yet, or 0
 * @param waited   how long that one was on the screen, in milliseconds
 * @param worth    what the storage last answered to a version that worked, see {@link Choice#worthOf}
 * @param apkReady the version of an APK that was ready and could not be copied, or 0
 * @param searched when we last searched for a new version
 * @param failures how often each version did not start
 */
record Memory(int running, int waiting, long waited, int worth, int apkReady, long searched, Map<Integer, Integer> failures) {

    static final Memory EMPTY = new Memory(0, 0, 0, 0, 0, 0, Map.of());
    private static final Pattern LINE = Pattern.compile("(running|worth|apkReady|searched|(?:waited|failed)\\.(\\d{1,9}))=(\\d{1,18})");

    Memory {
        failures = Collections.unmodifiableMap(new TreeMap<>(failures));
    }

    static Memory read(String text) {
        Memory memory = EMPTY;
        for (String line : text.split("\n")) {
            Matcher parts = LINE.matcher(line);
            if (!parts.matches()) continue;
            long value = Long.parseLong(parts.group(3));
            int number = (int) Math.min(value, Integer.MAX_VALUE);
            int version = parts.group(2) == null ? 0 : Integer.parseInt(parts.group(2));
            memory = switch (parts.group(1).split("\\.")[0]) {
                case "running" -> memory.withRunning(number);
                case "waited" -> memory.withWaited(version, value);
                case "worth" -> memory.withWorth(number);
                case "apkReady" -> memory.withApkReady(number);
                case "searched" -> memory.withSearched(value);
                default -> memory.withFailure(version, number);
            };
        }
        return memory;
    }

    String write() {
        StringBuilder text = new StringBuilder();
        text.append("running=").append(running).append("\nworth=").append(worth);
        text.append("\napkReady=").append(apkReady).append("\nsearched=").append(searched).append('\n');
        if (waiting != 0) text.append("waited.").append(waiting).append('=').append(waited).append('\n');
        failures.forEach((version, times) -> text.append("failed.").append(version).append('=').append(times).append('\n'));
        return text.toString();
    }

    int failuresOf(int version) {
        return failures.getOrDefault(version, 0);
    }

    /** A repair has all its time, also when the version before it had none left. */
    long waitedOf(int version) {
        return version == waiting ? waited : 0;
    }

    /** Leaving the app takes `running` away. So if it is still there, everything stopped while it was on the screen. */
    Memory afterProcessStart() {
        return running == 0 ? this : withOneMoreFailure(running);
    }

    Memory withOneMoreFailure(int version) {
        return withFailure(version, failuresOf(version) + 1).withRunning(0).withWaited(0, 0);
    }

    Memory withFailure(int version, int times) {
        Map<Integer, Integer> more = new TreeMap<>(failures);
        if (times == 0) more.remove(version);
        else more.put(version, times);
        return withFailures(more);
    }

    /** They do not matter any more. */
    Memory withoutFailuresUpTo(int version) {
        Map<Integer, Integer> higher = new TreeMap<>(failures);
        higher.keySet().removeIf(one -> one <= version);
        return withFailures(higher);
    }

    Memory withRunning(int value) {
        return new Memory(value, waiting, waited, worth, apkReady, searched, failures);
    }

    Memory withWaited(int version, long value) {
        return new Memory(running, version, value, worth, apkReady, searched, failures);
    }

    Memory withWorth(int value) {
        return new Memory(running, waiting, waited, value, apkReady, searched, failures);
    }

    Memory withApkReady(int value) {
        return new Memory(running, waiting, waited, worth, value, searched, failures);
    }

    Memory withSearched(long value) {
        return new Memory(running, waiting, waited, worth, apkReady, value, failures);
    }

    Memory withFailures(Map<Integer, Integer> value) {
        return new Memory(running, waiting, waited, worth, apkReady, searched, value);
    }
}
