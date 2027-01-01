// The program that runs the scripts of requests on a Mac. macOS has an engine for JavaScript, so this only starts that.
// See main.c for the other systems. Both run pm.js, and tests/scripts.py checks both.
#include <JavaScriptCore/JavaScriptCore.h>
#include "pm.h"
#include "lines.h"
#include <mach/mach.h>
#include <pthread.h>
#include <signal.h>
#include <sys/resource.h>
#include <sys/time.h>
#include <unistd.h>

extern int sandbox_init(const char *profile, unsigned long long flags, char **error);
extern const char kSBXProfilePureComputation[];

#define SECONDS 2
#define MEMORY (256u << 20)
#define TOO_LONG 3

static void late(int signal) { _exit(TOO_LONG); }

// The engine has no limit of its own for memory.
static void *watch(void *none) {
    for (;;) {
        task_vm_info_data_t now;
        mach_msg_type_number_t n = TASK_VM_INFO_COUNT;
        if (!task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&now, &n) && now.phys_footprint > MEMORY) _exit(1);
        usleep(5000);
    }
}

static JSStringRef text_of(const char *s) { return JSStringCreateWithUTF8CString(s); }

// Dates, languages and time zones are in files of macOS. It has to open them before it can't open anything any more.
static const char WARM[] = "const d = new Date(1e12); d.toString(); d.toLocaleString(); new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo' }).format(d);"
                           "(1234.5).toLocaleString(); 'a'.localeCompare('b'); 'e'.normalize('NFD'); /a/u.test('a')";

int main(void) {
    size_t n;
    char *text = line(&n);
    if (!text) return 1;
    JSGlobalContextRef warm = JSGlobalContextCreate(0), c = JSGlobalContextCreateInGroup(JSContextGetGroup(warm), 0);
    JSEvaluateScript(warm, text_of(WARM), 0, 0, 1, 0);
    // If a mistake in the engine let a script out, it would still find nothing here that it can open or start.
    struct rlimit none = {0, 0};
    setrlimit(RLIMIT_NOFILE, &none);
    setrlimit(RLIMIT_CORE, &none);
    char *why = 0;
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    if (sandbox_init(kSBXProfilePureComputation, 1, &why)) return 1;
    // Only the time that it works counts, and not the time that it waits for a reply.
    struct itimerval most = {{0, 0}, {SECONDS, 0}};
    signal(SIGPROF, late);
    setitimer(ITIMER_PROF, &most, 0);
    pthread_t other;
    pthread_create(&other, 0, watch, 0);
    JSValueRef bad = 0;
    JSObjectRef f = (JSObjectRef)JSEvaluateScript(c, text_of(PM), 0, text_of("app"), 1, &bad);
    if (bad) return 1;
    while (text) {
        JSStringRef s = text_of(text);
        JSValueRef in = JSValueMakeString(c, s), out;
        JSStringRelease(s);
        free(text);
        JSObjectCallAsFunction(c, f, 0, 1, &in, &bad);
        // What waits for a promise runs at the end of each call.
        do out = bad ? 0 : JSObjectCallAsFunction(c, f, 0, 0, 0, &bad);
        while (!bad && JSValueIsUndefined(c, out));
        s = bad ? 0 : JSValueToStringCopy(c, out, 0);
        if (!s) return 1;
        size_t room = JSStringGetMaximumUTF8CStringSize(s);
        text = malloc(room);
        if (!text) return 1;
        n = JSStringGetUTF8CString(s, text, room) - 1;
        JSStringRelease(s);
        fwrite(text, 1, n, stdout);
        putchar('\n');
        fflush(stdout);
        if (*text == '{') _exit(0);
        free(text);
        text = line(&n);
    }
    return 1;
}
