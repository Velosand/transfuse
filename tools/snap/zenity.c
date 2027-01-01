// Stands in for zenity in the snap, which has no GTK. It takes the words that src/pick.blood uses,
// asks the desktop's portal for a file dialog, and prints the path that was chosen.
#include <dbus/dbus.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define PORTAL "org.freedesktop.portal.Desktop"

static DBusMessageIter begin_option(DBusMessageIter *all, DBusMessageIter *entry, const char *key, const char *type) {
    DBusMessageIter value;
    dbus_message_iter_open_container(all, DBUS_TYPE_DICT_ENTRY, NULL, entry);
    dbus_message_iter_append_basic(entry, DBUS_TYPE_STRING, &key);
    dbus_message_iter_open_container(entry, DBUS_TYPE_VARIANT, type, &value);
    return value;
}

static void end_option(DBusMessageIter *all, DBusMessageIter *entry, DBusMessageIter *value) {
    dbus_message_iter_close_container(entry, value);
    dbus_message_iter_close_container(all, entry);
}

// A list with one filter, which has a pattern for each word.
static void add_filter(DBusMessageIter *all, char *words) {
    DBusMessageIter entry, value = begin_option(all, &entry, "filters", "a(sa(us))"), list, filter, patterns, pattern;
    const char *name = words;
    char *copy = strdup(words);
    dbus_uint32_t glob = 0;
    dbus_message_iter_open_container(&value, DBUS_TYPE_ARRAY, "(sa(us))", &list);
    dbus_message_iter_open_container(&list, DBUS_TYPE_STRUCT, NULL, &filter);
    dbus_message_iter_append_basic(&filter, DBUS_TYPE_STRING, &name);
    dbus_message_iter_open_container(&filter, DBUS_TYPE_ARRAY, "(us)", &patterns);
    for (char *word = strtok(copy, " "); word; word = strtok(NULL, " ")) {
        dbus_message_iter_open_container(&patterns, DBUS_TYPE_STRUCT, NULL, &pattern);
        dbus_message_iter_append_basic(&pattern, DBUS_TYPE_UINT32, &glob);
        dbus_message_iter_append_basic(&pattern, DBUS_TYPE_STRING, &word);
        dbus_message_iter_close_container(&patterns, &pattern);
    }
    dbus_message_iter_close_container(&filter, &patterns);
    dbus_message_iter_close_container(&list, &filter);
    dbus_message_iter_close_container(&value, &list);
    end_option(all, &entry, &value);
    free(copy);
}

static int hex(char c) { return c >= '0' && c <= '9' ? c - '0' : (c | 32) >= 'a' && (c | 32) <= 'f' ? (c | 32) - 'a' + 10 : -1; }

// Prints the path of `file:///a%20b`.
static int print_path(const char *uri) {
    if (strncmp(uri, "file://", 7)) return 1;
    for (const char *c = uri + 7; *c; c++) {
        if (*c == '%' && hex(c[1]) >= 0 && hex(c[2]) >= 0) { putchar(hex(c[1]) * 16 + hex(c[2])); c += 2; }
        else putchar(*c);
    }
    putchar('\n');
    return 0;
}

// The answer is a number, which is 0 if something was chosen, and a dictionary with `uris`.
static int answer(DBusMessage *m) {
    DBusMessageIter it, all, entry, value, list;
    dbus_uint32_t code = 1;
    if (!dbus_message_iter_init(m, &it) || dbus_message_iter_get_arg_type(&it) != DBUS_TYPE_UINT32) return 1;
    dbus_message_iter_get_basic(&it, &code);
    if (code || !dbus_message_iter_next(&it) || dbus_message_iter_get_arg_type(&it) != DBUS_TYPE_ARRAY) return 1;
    for (dbus_message_iter_recurse(&it, &all); dbus_message_iter_get_arg_type(&all) == DBUS_TYPE_DICT_ENTRY; dbus_message_iter_next(&all)) {
        const char *key, *uri;
        dbus_message_iter_recurse(&all, &entry);
        dbus_message_iter_get_basic(&entry, &key);
        if (strcmp(key, "uris")) continue;
        dbus_message_iter_next(&entry);
        dbus_message_iter_recurse(&entry, &value);
        if (dbus_message_iter_get_arg_type(&value) != DBUS_TYPE_ARRAY) return 1;
        dbus_message_iter_recurse(&value, &list);
        if (dbus_message_iter_get_arg_type(&list) != DBUS_TYPE_STRING) return 1;
        dbus_message_iter_get_basic(&list, &uri);
        return print_path(uri);
    }
    return 1;
}

int main(int argc, char **argv) {
    const char *title = "", *name = NULL, *parent = "";
    char *filter = NULL;
    dbus_bool_t yes = TRUE;
    int folder = 0, save = 0;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--directory")) folder = 1;
        else if (!strcmp(argv[i], "--save")) save = 1;
        else if (!strncmp(argv[i], "--title=", 8)) title = argv[i] + 8;
        else if (!strncmp(argv[i], "--filename=", 11)) name = argv[i] + 11;
        else if (!strncmp(argv[i], "--file-filter=", 14)) filter = argv[i] + 14;
    }
    DBusConnection *bus = dbus_bus_get_private(DBUS_BUS_SESSION, NULL);
    if (!bus) return 1;
    // From before the question, so that a quick answer isn't missed.
    dbus_bus_add_match(bus, "type='signal',interface='org.freedesktop.portal.Request',member='Response'", NULL);
    DBusMessage *ask = dbus_message_new_method_call(PORTAL, "/org/freedesktop/portal/desktop", "org.freedesktop.portal.FileChooser", save ? "SaveFile" : "OpenFile");
    DBusMessageIter it, all, entry, value;
    dbus_message_iter_init_append(ask, &it);
    dbus_message_iter_append_basic(&it, DBUS_TYPE_STRING, &parent);
    dbus_message_iter_append_basic(&it, DBUS_TYPE_STRING, &title);
    dbus_message_iter_open_container(&it, DBUS_TYPE_ARRAY, "{sv}", &all);
    if (folder) { value = begin_option(&all, &entry, "directory", "b"); dbus_message_iter_append_basic(&value, DBUS_TYPE_BOOLEAN, &yes); end_option(&all, &entry, &value); }
    if (name) { value = begin_option(&all, &entry, "current_name", "s"); dbus_message_iter_append_basic(&value, DBUS_TYPE_STRING, &name); end_option(&all, &entry, &value); }
    if (filter) add_filter(&all, filter);
    dbus_message_iter_close_container(&it, &all);
    DBusError why = DBUS_ERROR_INIT;
    DBusMessage *got = dbus_connection_send_with_reply_and_block(bus, ask, 30000, &why);
    if (!got) { fprintf(stderr, "%s\n", why.message); return 1; }
    while (dbus_connection_read_write(bus, -1)) {
        DBusMessage *m;
        while ((m = dbus_connection_pop_message(bus))) {
            if (dbus_message_is_signal(m, "org.freedesktop.portal.Request", "Response")) return answer(m);
            dbus_message_unref(m);
        }
    }
    return 1;
}
