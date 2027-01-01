// Clicks and types inside the app, for tests/use-mac.sh. The app stays in the background.
// $STEPS is a file with a step on each line: click X Y | double X Y | drag X Y X2 | type TEXT | key CODE CHARACTER [cmd] | wait SECONDS | mark FILE | frame FILE | system light or dark | over FILE | drop
#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>

static void on(void (^b)(void)) { dispatch_sync(dispatch_get_main_queue(), b); }
static NSWindow *window(void) {
    for (NSWindow *w in NSApp.windows) if (w.isVisible && w.frame.size.width > 900) return w;
    return nil;
}
static double now(void) { return NSProcessInfo.processInfo.systemUptime; }
static void key(int code, NSString *s, NSUInteger flags) {
    on(^{
        NSEventType t[] = {NSEventTypeKeyDown, NSEventTypeKeyUp};
        for (int i = 0; i < 2; i++)
            [NSApp postEvent:[NSEvent keyEventWithType:t[i] location:NSZeroPoint modifierFlags:flags timestamp:now() windowNumber:window().windowNumber
                context:nil characters:s charactersIgnoringModifiers:s isARepeat:NO keyCode:code] atStart:NO];
    });
    usleep(15000);
}
static void click(double x, double y, int clicks) {
    on(^{
        NSWindow *w = window();
        NSPoint at = NSMakePoint(x, w.contentView.frame.size.height - y);
        NSEventType t[] = {NSEventTypeMouseMoved, NSEventTypeLeftMouseDown, NSEventTypeLeftMouseUp};
        for (int i = 0; i < 3; i++)
            [NSApp postEvent:[NSEvent mouseEventWithType:t[i] location:at modifierFlags:0 timestamp:now() windowNumber:w.windowNumber
                context:nil eventNumber:i clickCount:i > 0 ? clicks : 0 pressure:i == 1] atStart:NO];
    });
    usleep(200000);
}
// Presses the button at X Y, moves to X2 and lets go there.
static void drag(double x, double y, double x2) {
    NSEventType t[] = {NSEventTypeMouseMoved, NSEventTypeLeftMouseDown, NSEventTypeLeftMouseDragged, NSEventTypeLeftMouseDragged, NSEventTypeLeftMouseUp};
    double at[] = {x, x, (x + x2) / 2, x2, x2};
    for (int i = 0; i < 5; i++) {
        NSEventType type = t[i];
        double to = at[i];
        on(^{
            NSWindow *w = window();
            [NSApp postEvent:[NSEvent mouseEventWithType:type location:NSMakePoint(to, w.contentView.frame.size.height - y) modifierFlags:0 timestamp:now()
                windowNumber:w.windowNumber context:nil eventNumber:i clickCount:i > 0 pressure:i > 0 && i < 4] atStart:NO];
        });
        usleep(60000);
    }
}
// A file that is dragged over the window. The system gives the window one of these too.
@interface Dragged : NSObject
@property NSPasteboard *draggingPasteboard;
@end
@implementation Dragged
@end
static Dragged *dragged;
static void over(NSString *file) {
    on(^{
        // Dropping brings the app to the front, which would be in the way here.
        method_setImplementation(class_getInstanceMethod(NSApplication.class, @selector(activate)), imp_implementationWithBlock(^(id app) {}));
        dragged = [Dragged new];
        dragged.draggingPasteboard = [NSPasteboard pasteboardWithUniqueName];
        [dragged.draggingPasteboard writeObjects:@[[NSURL fileURLWithPath:file]]];
        [(id)window() draggingEntered:(id)dragged];
    });
}
static void drop(void) { on(^{ [(id)window() performDragOperation:(id)dragged]; }); }
static void run(void) {
    __block bool open = false;
    while (!open) { usleep(100000); on(^{ open = window() != nil; }); }
    sleep(1);
    NSString *steps = [NSString stringWithContentsOfFile:@(getenv("STEPS")) encoding:NSUTF8StringEncoding error:nil];
    for (NSString *line in [steps componentsSeparatedByString:@"\n"]) {
        NSArray<NSString *> *p = [line componentsSeparatedByString:@" "];
        if ([p[0] isEqual:@"click"]) click(p[1].doubleValue, p[2].doubleValue, 1);
        else if ([p[0] isEqual:@"double"]) for (int i = 1; i < 3; i++) click(p[1].doubleValue, p[2].doubleValue, i);
        else if ([p[0] isEqual:@"drag"]) drag(p[1].doubleValue, p[2].doubleValue, p[3].doubleValue);
        // As if the system went light or dark. Only this app sees it.
        else if ([p[0] isEqual:@"system"]) { on(^{ NSApp.appearance = [NSAppearance appearanceNamed:[p[1] isEqual:@"light"] ? NSAppearanceNameAqua : NSAppearanceNameDarkAqua]; }); usleep(300000); }
        // The size of the window.
        else if ([p[0] isEqual:@"frame"]) on(^{ [NSStringFromSize(window().frame.size) writeToFile:p[1] atomically:YES encoding:NSUTF8StringEncoding error:nil]; });
        else if ([p[0] isEqual:@"over"]) over([line substringFromIndex:5]);
        else if ([p[0] isEqual:@"drop"]) drop();
        else if ([p[0] isEqual:@"wait"]) usleep(p[1].doubleValue * 1e6);
        else if ([p[0] isEqual:@"key"]) { key(p[1].intValue, [p[2] isEqual:@"return"] ? @"\r" : p[2], p.count > 3 ? NSEventModifierFlagCommand : 0); usleep(150000); }
        else if ([p[0] isEqual:@"type"]) for (NSUInteger i = 5; i < line.length; i++) key(0, [line substringWithRange:NSMakeRange(i, 1)], 0);
        // A mark writes the window's number, then waits until the test has taken its picture and removed the file.
        else if ([p[0] isEqual:@"mark"]) {
            __block long number;
            on(^{ number = window().windowNumber; });
            [[NSString stringWithFormat:@"%ld", number] writeToFile:p[1] atomically:YES encoding:NSUTF8StringEncoding error:nil];
            for (int i = 0; i < 50 && !access(p[1].UTF8String, F_OK); i++) usleep(100000);
        }
    }
}
__attribute__((constructor)) static void start(void) {
    if (getenv("STEPS")) dispatch_async(dispatch_get_global_queue(0, 0), ^{ @autoreleasepool { run(); } });
}
