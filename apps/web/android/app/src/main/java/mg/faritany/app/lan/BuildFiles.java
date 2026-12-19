package mg.faritany.app.lan;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * The web files that a guest phone gets: the same build that this app shows. After an in-app
 * update that is the downloaded build (files/updates/v...); otherwise, and after a rollback,
 * the APK's own copy. The folder is looked up at every request, so a guest always gets the
 * build in use, never a mix: a file missing from a downloaded build is missing, not taken from
 * the APK.
 */
public final class BuildFiles implements LanServer.Files {
    /** The downloaded build in use, or null when the APK's own files are. */
    public interface Folder {
        File get();
    }

    private final Folder folder;
    private final LanServer.Files builtIn;

    public BuildFiles(Folder folder, LanServer.Files builtIn) {
        this.folder = folder;
        this.builtIn = builtIn;
    }

    @Override
    public InputStream open(String path) throws IOException {
        File dir = folder.get();
        if (dir == null) return builtIn.open(path);
        if (!path.startsWith("/")) return null;
        File file = new File(dir, path.substring(1));
        // LanServer already refuses "..": this also keeps out links that lead outside the build.
        String inside = dir.getCanonicalPath() + File.separator;
        if (!file.getCanonicalPath().startsWith(inside) || !file.isFile()) return null;
        return new FileInputStream(file);
    }
}
