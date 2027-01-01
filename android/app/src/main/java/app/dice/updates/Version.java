package app.dice.updates;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** `2.1.3` is 2001003, as in `android/app/build.gradle`. */
final class Version {

    private static final Pattern NAME = Pattern.compile("(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})");

    private Version() {}

    static int of(String name) throws Refused {
        Matcher parts = NAME.matcher(name);
        if (!parts.matches()) throw new Refused("Not a version: " + name);
        int code = 0;
        for (int part = 1; part <= 3; part++) code = code * 1000 + Integer.parseInt(parts.group(part));
        return code;
    }

    static String nameOf(int version) {
        return version / 1_000_000 + "." + (version / 1000) % 1000 + "." + version % 1000;
    }
}
