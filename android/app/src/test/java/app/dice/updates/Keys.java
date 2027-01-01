package app.dice.updates;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.ByteArrayOutputStream;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;

/** Keys for these tests, made on the spot, and what we do with them for a release. */
final class Keys {

    static final KeyPair UPDATE = pair("EC");
    static final KeyPair APP = pair("RSA");

    private Keys() {}

    static KeyPair pair(String kind) {
        try {
            KeyPairGenerator maker = KeyPairGenerator.getInstance(kind);
            maker.initialize(kind.equals("EC") ? 256 : 2048);
            return maker.generateKeyPair();
        } catch (Exception problem) {
            throw new AssertionError(problem);
        }
    }

    static byte[] signed(KeyPair key, String lines) throws Exception {
        boolean isRsa = key.getPrivate().getAlgorithm().equals("RSA");
        Signature signer = Signature.getInstance(isRsa ? "SHA256withRSA" : "SHA256withECDSA");
        signer.initSign(key.getPrivate());
        signer.update(lines.getBytes(UTF_8));
        ByteArrayOutputStream file = new ByteArrayOutputStream();
        file.write(Base64.getEncoder().encode(signer.sign()));
        file.write('\n');
        file.write(lines.getBytes(UTF_8));
        return file.toByteArray();
    }
}
