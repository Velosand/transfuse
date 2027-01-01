// What QuickJS uses of this file, for Windows, which has none.
#pragma once
#include <malloc.h>
#include <time.h>
struct timeval { long tv_sec, tv_usec; };
static int gettimeofday(struct timeval *t, void *zone) {
    struct timespec now;
    timespec_get(&now, TIME_UTC);
    t->tv_sec = (long)now.tv_sec;
    t->tv_usec = now.tv_nsec / 1000;
    return 0;
}
#define alloca _alloca
