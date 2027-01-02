import static java.nio.charset.StandardCharsets.US_ASCII;

import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.util.Base64;

/**
 * Signs the list with the newest version, see decision 0015. It reads the lines and writes the signed file.
 *   KEY_PASSWORD=... java Sign.java key.p12 < lines > latest
 */
class Sign {

    public static void main(String[] words) throws Exception {
        char[] password = System.getenv("KEY_PASSWORD").toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (FileInputStream file = new FileInputStream(words[0])) {
            store.load(file, password);
        }
        PrivateKey key = (PrivateKey) store.getKey(store.aliases().nextElement(), password);
        byte[] lines = System.in.readAllBytes();
        if (!new String(lines, US_ASCII).endsWith("\n")) throw new IllegalArgumentException("The last line has no end");
        // As in Latest.java: the kind of key decides.
        Signature signature = Signature.getInstance(key.getAlgorithm().equals("RSA") ? "SHA256withRSA" : "SHA256withECDSA");
        signature.initSign(key);
        signature.update(lines);
        System.out.write(Base64.getEncoder().encode(signature.sign()));
        System.out.write('\n');
        System.out.write(lines);
        System.out.flush();
    }
}
