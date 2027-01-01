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
 * @param waited   how long it was on the screen without being ready, in milliseconds
 * @param worth    what the storage last answered to a version that worked, see {@link Choice#worthOf}
 * @param apkReady the version of an APK that was ready and could not be copied, or 0
 * @param looked   when we last looked for a new version
 * @param failures how often each version did not start
 */
record Memory(int running, long waited, int worth, int apkReady, long looked, Map<Integer, Integer> failures) {

    static final Memory EMPTY = new Memory(0, 0, 0, 0, 0, Map.of());
    private static final Pattern LINE = Pattern.compile("(running|waited|worth|apkReady|looked|failed\\.(\\d{1,9}))=(\\d{1,18})");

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
            memory = switch (parts.group(1)) {
                case "running" -> memory.withRunning(number);
                case "waited" -> memory.withWaited(value);
                case "worth" -> memory.withWorth(number);
                case "apkReady" -> memory.withApkReady(number);
                case "looked" -> memory.withLooked(value);
                default -> memory.withFailure(Integer.parseInt(parts.group(2)), number);
            };
        }
        return memory;
    }

    String write() {
        StringBuilder text = new StringBuilder();
        text.append("running=").append(running).append("\nwaited=").append(waited).append("\nworth=").append(worth);
        text.append("\napkReady=").append(apkReady).append("\nlooked=").append(looked).append('\n');
        failures.forEach((version, times) -> text.append("failed.").append(version).append('=').append(times).append('\n'));
        return text.toString();
    }

    int failuresOf(int version) {
        return failures.getOrDefault(version, 0);
    }

    /** Leaving the app takes `running` away. So if it is still there, everything stopped while it was on the screen. */
    Memory afterProcessStart() {
        return running == 0 ? this : withOneMoreFailure(running);
    }

    Memory withOneMoreFailure(int version) {
        return withFailure(version, failuresOf(version) + 1).withRunning(0).withWaited(0);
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
        return new Memory(value, waited, worth, apkReady, looked, failures);
    }

    Memory withWaited(long value) {
        return new Memory(running, value, worth, apkReady, looked, failures);
    }

    Memory withWorth(int value) {
        return new Memory(running, waited, value, apkReady, looked, failures);
    }

    Memory withApkReady(int value) {
        return new Memory(running, waited, worth, value, looked, failures);
    }

    Memory withLooked(long value) {
        return new Memory(running, waited, worth, apkReady, value, failures);
    }

    Memory withFailures(Map<Integer, Integer> value) {
        return new Memory(running, waited, worth, apkReady, looked, value);
    }
}
