package udeos.reload; // not the unnamed one: obfuscated games keep their signed classes there, and Java refuses to mix

import java.io.File;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Method;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;

/**
 * Java agent the launcher loads into a texture pack's test game: every time
 * the trigger file changes it does what F3+T does (reload the resource packs).
 * Argument: class|getInstance|reloadResourcePacks|trigger file, with the names
 * the running version uses (obfuscated before 26.1, see mappings.go).
 */
public class Reload implements Runnable {
    private final Instrumentation inst;
    private final String cls, get, reload;
    private final File trigger;

    private Reload(Instrumentation inst, String[] a) {
        this.inst = inst;
        cls = a[0];
        get = a[1];
        reload = a[2];
        trigger = new File(a[3]);
    }

    public static void premain(String args, Instrumentation inst) {
        Thread t = new Thread(new Reload(inst, args.split("\\|", 4)), "Udeos texture reload");
        t.setDaemon(true);
        t.start();
    }

    @Override
    public void run() {
        long seen = trigger.lastModified();
        while (true) {
            try {
                Thread.sleep(250);
                long now = trigger.lastModified();
                if (now != seen) {
                    seen = now;
                    reload();
                }
            } catch (InterruptedException e) {
                return;
            } catch (Throwable e) {
                System.out.println("[Udeos] texture reload failed: " + e);
            }
        }
    }

    private void reload() throws Exception {
        for (Class<?> c : inst.getAllLoadedClasses()) {
            if (!c.getName().equals(cls)) continue;
            final Object game = noArgs(c, get, c).invoke(null);
            if (game == null) return; // still starting: it reads the new files anyway
            final Method m = noArgs(c, reload, CompletableFuture.class);
            // The game's own queue: a reload must run on its main thread.
            ((Executor) game).execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        m.invoke(game);
                        System.out.println("[Udeos] textures reloaded");
                    } catch (Exception e) {
                        System.out.println("[Udeos] texture reload failed: " + e);
                    }
                }
            });
            return;
        }
    }

    /** By return type too: obfuscated names are reused a lot. */
    private static Method noArgs(Class<?> c, String name, Class<?> returns) throws NoSuchMethodException {
        for (Method m : c.getDeclaredMethods()) {
            if (m.getName().equals(name) && m.getParameterTypes().length == 0 && m.getReturnType() == returns) {
                m.setAccessible(true);
                return m;
            }
        }
        throw new NoSuchMethodException(name);
    }
}
