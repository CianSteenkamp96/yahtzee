package app.dice.updates;

import static org.junit.Assert.assertEquals;

import java.util.Map;
import org.junit.Test;

public class MemoryTest {

    @Test
    public void everythingComesBack() {
        Memory memory = new Memory(6, 7, 1234, 2, 5, 99L, Map.of(6, 1, 8, 2));
        assertEquals(memory, Memory.read(memory.write()));
        assertEquals(Memory.EMPTY, Memory.read(Memory.EMPTY.write()));
    }

    @Test
    public void damageIsReadAsNothing() {
        for (String text : new String[] { "", "\u0000\u0000", "worth=x", "failed.6=x", "failed.=1", "waited.=1", "\\u12" }) {
            assertEquals(Memory.EMPTY, Memory.read(text));
        }
        // The rest stays.
        assertEquals(2, Memory.read("waited.6=x\nworth=2").worth());
    }

    @Test
    public void aVersionThatRanWhenTheProcessDiedHasFailed() {
        Memory before = Memory.EMPTY.withRunning(6).withWaited(6, 500);
        Memory after = before.afterProcessStart();
        assertEquals(1, after.failuresOf(6));
        assertEquals(0, after.running());
        assertEquals(0, after.waitedOf(6));
        assertEquals(after, after.afterProcessStart());
    }

    @Test
    public void timeOnTheScreenIsKeptWhenSomeoneOnlyLeft() {
        Memory left = Memory.EMPTY.withRunning(6).withWaited(6, 500).withRunning(0);
        assertEquals(500, left.afterProcessStart().waitedOf(6));
        assertEquals(0, left.afterProcessStart().failuresOf(6));
    }
}
