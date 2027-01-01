// The program that runs the scripts of requests on Windows and Linux. See mac.c for the one of the Mac.
// It is QuickJS and nothing else: a script can compute, but there is no function for a file, a connection, another
// program or the environment. A request of a script goes to the app as text, and the app decides about it.
#include "quickjs.h"
#include "pm.h"
#include "lines.h"
#include <time.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#include <windows.h>
// There, clock() goes on while other programs run.
static clock_t used(void) {
    FILETIME a, b, k, u;
    GetProcessTimes(GetCurrentProcess(), &a, &b, &k, &u);
    return (clock_t)((((ULONGLONG)(k.dwHighDateTime + u.dwHighDateTime) << 32) + k.dwLowDateTime + u.dwLowDateTime) / (10000000 / CLOCKS_PER_SEC));
}
#define clock used
#else
#include <sys/resource.h>
#endif

#define SECONDS 2
#define MEMORY (256u << 20)
#define TOO_LONG 3

static clock_t end;
static int late(JSRuntime *rt, void *none) { return clock() > end; }

static int fail(JSContext *c) {
    if (clock() > end) return TOO_LONG;
    JSValue e = JS_GetException(c);
    const char *s = JS_ToCString(c, e);
    fputs(s ? s : "out of memory", stderr);
    return 1;
}

int main(void) {
#ifdef _WIN32
    _setmode(0, _O_BINARY);
    _setmode(1, _O_BINARY);
    _setmode(2, _O_BINARY);
#endif
    size_t n;
    char *text = line(&n);
    if (!text) return 1;
    // If a mistake in QuickJS let a script out, it would still find nothing here that it can open or start.
#ifndef _WIN32
    struct rlimit none = {0, 0};
    setrlimit(RLIMIT_NOFILE, &none);
    setrlimit(RLIMIT_CORE, &none);
#endif
    end = clock() + SECONDS * CLOCKS_PER_SEC;
    JSRuntime *rt = JS_NewRuntime();
    if (!rt) return 1;
    JS_SetMemoryLimit(rt, MEMORY);
    JS_SetMaxStackSize(rt, 512 << 10);
    JS_SetInterruptHandler(rt, late, 0);
    JSContext *c = JS_NewContextRaw(rt), *at;
    if (!c || JS_AddIntrinsicBaseObjects(c) || JS_AddIntrinsicDate(c) || JS_AddIntrinsicEval(c) || JS_AddIntrinsicRegExp(c)
        || JS_AddIntrinsicJSON(c) || JS_AddIntrinsicProxy(c) || JS_AddIntrinsicMapSet(c) || JS_AddIntrinsicTypedArrays(c)
        || JS_AddIntrinsicPromise(c) || JS_AddIntrinsicStringNormalize(c)) return 1;
    JSValue f = JS_Eval(c, PM, sizeof PM - 1, "app", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(f)) return fail(c);
    while (text) {
        JSValue in = JS_NewStringLen(c, text, n);
        free(text);
        if (JS_IsException(JS_Call(c, f, JS_UNDEFINED, 1, &in))) return fail(c);
        JS_FreeValue(c, in);
        JSValue out;
        do {
            for (int more = 1; more;) {
                more = JS_ExecutePendingJob(rt, &at);
                if (more < 0) return fail(at);
            }
            if (clock() > end) return TOO_LONG;
            out = JS_Call(c, f, JS_UNDEFINED, 0, 0);
            if (JS_IsException(out)) return fail(c);
        } while (JS_IsUndefined(out));
        const char *s = JS_ToCStringLen(c, &n, out);
        if (!s) return fail(c);
        fwrite(s, 1, n, stdout);
        putchar('\n');
        fflush(stdout);
        // The system takes the memory back faster than QuickJS would.
        if (*s == '{') _Exit(0);
        JS_FreeCString(c, s);
        JS_FreeValue(c, out);
        text = line(&n);
    }
    return 1;
}
