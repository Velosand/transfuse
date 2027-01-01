// The app and this program talk in lines of JSON. The app writes what there is to do, and the answer is the result,
// which starts with `{`, or a request to send, which starts with `[`. The reply to that is the next line of the app.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// One line without its end, or nothing if the app is gone.
static char *line(size_t *n) {
    size_t room = 1 << 16;
    char *text = malloc(room);
    *n = 0;
    while (text && fgets(text + *n, (int)(room - *n), stdin)) {
        *n += strlen(text + *n);
        if (text[*n - 1] == '\n') { text[--*n] = 0; return text; }
        if (*n == room - 1) { char *more = realloc(text, room *= 2); if (!more) break; text = more; }
    }
    if (text && *n) return text;
    free(text);
    return 0;
}
