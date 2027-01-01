package app.dice.updates;

import java.io.IOException;

/** Something that is not ours, or not as announced. Trying again does not help. */
class Refused extends IOException {

    Refused(String why) {
        super(why);
    }
}
