package app.dice.updates;

import static java.nio.charset.StandardCharsets.US_ASCII;

import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.security.Signature;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The signed file that says which version is the newest: a line with the signature, and then the lines that were
 * signed. See decision 0015.
 *
 * @param side    the lowest number of the Android side that can carry its web files
 * @param android the lowest Android that can carry its APK
 * @param isReset the update key was stolen: what came with it goes, and this APK has another one. Only the app key can say so
 */
record Latest(int version, int side, int android, Item web, Item apk, boolean isByAppKey, boolean isReset) {

    static final int MOST_BYTES = 4096;
    /** Far more than we need, and little enough for every phone. */
    private static final long BIGGEST = 100_000_000;

    record Item(String name, long size, String hash) {}

    /** Reads nothing before the signature is right. `updateKey` is `null` when the app has none. */
    static Latest read(byte[] file, String id, PublicKey updateKey, List<PublicKey> appKeys) throws Refused {
        int end = 0;
        while (end < file.length && file[end] != '\n') end++;
        if (file.length > MOST_BYTES || end >= file.length - 1) throw new Refused("Not a list of versions");
        byte[] signature = decoded(Arrays.copyOf(file, end));
        byte[] signed = Arrays.copyOfRange(file, end + 1, file.length);

        boolean isByUpdateKey = updateKey != null && isBy(updateKey, signature, signed);
        if (!isByUpdateKey && appKeys.stream().noneMatch(key -> isBy(key, signature, signed))) throw new Refused("Not signed by us");

        Map<String, String> lines = new HashMap<>();
        for (String line : new String(signed, US_ASCII).split("\n")) {
            String[] parts = line.split("=", 2);
            if (parts.length != 2 || lines.put(parts[0], parts[1]) != null) throw new Refused("A strange line: " + line);
        }
        if (!id.equals(lines.get("app"))) throw new Refused("For another app");
        String reset = lines.get("reset");
        if (reset != null && (isByUpdateKey || !reset.equals("yes"))) throw new Refused("A strange reset");
        return new Latest(
            Version.of(valueOf(lines, "version")),
            (int) number(valueOf(lines, "side"), 1_000_000),
            (int) number(valueOf(lines, "android"), 1_000),
            item(valueOf(lines, "web")),
            item(valueOf(lines, "apk")),
            !isByUpdateKey,
            reset != null
        );
    }

    private static byte[] decoded(byte[] line) throws Refused {
        try {
            byte[] bytes = Base64.getDecoder().decode(line);
            // The last letter has room for bits that mean nothing. One signature is written in one way.
            if (!Arrays.equals(Base64.getEncoder().encode(bytes), line)) throw new Refused("A strange signature");
            return bytes;
        } catch (IllegalArgumentException problem) {
            throw new Refused("No signature");
        }
    }

    /** The key says how it signs, and never the file. */
    private static boolean isBy(PublicKey key, byte[] signature, byte[] signed) {
        try {
            Signature check = Signature.getInstance(key.getAlgorithm().equals("RSA") ? "SHA256withRSA" : "SHA256withECDSA");
            check.initVerify(key);
            check.update(signed);
            return check.verify(signature);
        } catch (GeneralSecurityException problem) {
            return false;
        }
    }

    private static String valueOf(Map<String, String> lines, String name) throws Refused {
        String value = lines.get(name);
        if (value == null) throw new Refused("No " + name);
        return value;
    }

    private static long number(String text, long most) throws Refused {
        if (!text.matches("\\d{1,12}") || Long.parseLong(text) > most) throw new Refused("A strange number: " + text);
        return Long.parseLong(text);
    }

    private static Item item(String text) throws Refused {
        String[] parts = text.split(" ");
        boolean isGood = parts.length == 3 && parts[0].matches("[a-z0-9][a-z0-9.-]{0,99}") && parts[2].matches("[0-9a-f]{64}");
        if (!isGood) throw new Refused("A strange file: " + text);
        return new Item(parts[0], number(parts[1], BIGGEST), parts[2]);
    }
}
