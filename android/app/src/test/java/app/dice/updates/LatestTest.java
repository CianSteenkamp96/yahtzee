package app.dice.updates;

import static app.dice.updates.Keys.APP;
import static app.dice.updates.Keys.UPDATE;
import static app.dice.updates.Keys.pair;
import static app.dice.updates.Keys.signed;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.security.PublicKey;
import java.util.List;
import org.junit.Test;

public class LatestTest {

    private static final String ID = "one.two.test";
    private static final String HASH = "a".repeat(64);
    private static final String LINES = """
        app=one.two.test
        version=2.1.4
        side=3
        android=26
        web=web-2.1.4.zip 500000 %s
        apk=app-2.1.4.apk 1100000 %s
        """.formatted(HASH, HASH);

    private static Latest read(byte[] file) throws Refused {
        return Latest.read(file, ID, UPDATE.getPublic(), List.<PublicKey>of(APP.getPublic()));
    }

    private static void refuses(byte[] file) {
        assertThrows(Refused.class, () -> read(file));
    }

    @Test
    public void whatWeSignedIsRead() throws Exception {
        Latest latest = read(signed(UPDATE, LINES));
        assertEquals(2001004, latest.version());
        assertEquals(3, latest.side());
        assertEquals(26, latest.android());
        assertEquals(new Latest.Item("web-2.1.4.zip", 500000, HASH), latest.web());
        assertEquals(new Latest.Item("app-2.1.4.apk", 1100000, HASH), latest.apk());
        assertFalse(latest.isByAppKey());
    }

    @Test
    public void theAppKeyCanTakeThePlaceOfTheUpdateKey() throws Exception {
        assertTrue(read(signed(APP, LINES)).isByAppKey());
        assertTrue(Latest.read(signed(APP, LINES), ID, null, List.of(APP.getPublic())).isByAppKey());
    }

    @Test
    public void onlyTheAppKeyCanSayThatTheUpdateKeyWasStolen() throws Exception {
        assertFalse(read(signed(APP, LINES)).isReset());
        assertTrue(read(signed(APP, LINES + "reset=yes\n")).isReset());
        refuses(signed(UPDATE, LINES + "reset=yes\n"));
        refuses(signed(APP, LINES + "reset=no\n"));
    }

    @Test
    public void anotherKeyIsRefused() throws Exception {
        refuses(signed(pair("EC"), LINES));
        refuses(signed(pair("RSA"), LINES));
    }

    @Test
    public void everyChangedByteIsRefused() throws Exception {
        byte[] good = signed(UPDATE, LINES);
        for (int at = 0; at < good.length; at++) {
            byte[] changed = good.clone();
            changed[at] ^= 1;
            refuses(changed);
        }
    }

    @Test
    public void aSignatureIsWrittenInOneWay() throws Exception {
        // 256 bytes leave four bits in the last letter that mean nothing.
        byte[] good = signed(APP, LINES);
        int last = new String(good, UTF_8).indexOf("==\n") - 1;
        good[last]++;
        refuses(good);
    }

    @Test
    public void anotherAppIsRefusedAlsoWithOurKey() throws Exception {
        refuses(signed(UPDATE, LINES.replace(ID, "one.two.three")));
    }

    @Test
    public void nonsenseIsRefused() throws Exception {
        refuses(new byte[0]);
        refuses("\n".getBytes(UTF_8));
        refuses("no lines".getBytes(UTF_8));
        refuses(signed(UPDATE, LINES + "more=" + "x".repeat(5000) + "\n"));
        for (String line : LINES.split("\n")) refuses(signed(UPDATE, LINES.replace(line + "\n", "")));
        refuses(signed(UPDATE, LINES.replace("2.1.4\n", "2.1\n")));
        refuses(signed(UPDATE, LINES.replace("2.1.4\n", "2.1.1000\n")));
        refuses(signed(UPDATE, LINES.replace("side=3", "side=x")));
        refuses(signed(UPDATE, LINES.replace("web-2.1.4.zip", "../web.zip")));
        refuses(signed(UPDATE, LINES.replace("500000", "-5")));
        refuses(signed(UPDATE, LINES.replace("500000", "99999999999")));
        refuses(signed(UPDATE, LINES.replace(HASH, "abc")));
        refuses(signed(UPDATE, LINES + "version=9.9.9\n"));
    }

    @Test
    public void aLineOfALaterTimeIsNoProblem() throws Exception {
        assertEquals(2001004, read(signed(UPDATE, LINES + "new=thing\n")).version());
    }
}
