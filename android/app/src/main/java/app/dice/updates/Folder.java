package app.dice.updates;

/**
 * A version that was downloaded, or copied out of the APK, as a whole.
 *
 * @param isReady       it has worked on this phone
 * @param isByUpdateKey it came with the update key, and not with the app key or the APK
 */
record Folder(int version, boolean isReady, boolean isByUpdateKey) {}
