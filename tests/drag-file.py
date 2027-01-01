#!/usr/bin/env python3
"""A window with files to drag, like one of a file manager. Usage: drag-file.py FILE... It needs GTK 3."""
import pathlib, sys
import gi
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, Gtk

window = Gtk.Window(title="Files to drag")
window.set_default_size(200, 120)
window.drag_source_set(Gdk.ModifierType.BUTTON1_MASK, [], Gdk.DragAction.COPY)
window.drag_source_add_uri_targets()
window.connect("drag-data-get", lambda w, c, data, info, time: data.set_uris([pathlib.Path(f).resolve().as_uri() for f in sys.argv[1:]]))
window.connect("drag-end", lambda w, c: print("drag ended", flush=True))
window.connect("drag-failed", lambda w, c, why: print("drag failed", flush=True))
window.connect("destroy", Gtk.main_quit)
window.show_all()
Gtk.main()
