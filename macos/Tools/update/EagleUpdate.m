// Unity invokes the bridge on the application's main thread. Sparkle owns the
// confirmation, progress, cancellation and relaunch windows only after Install.
#import <Sparkle/Sparkle.h>

typedef enum {
    Idle, Checking, Available, Current, Failed, Installing
} UpdateState;

@interface EagleUpdate : NSObject <SPUUpdaterDelegate>
@property(nonatomic, strong) SPUStandardUpdaterController *controller;
@property(nonatomic) UpdateState state;
@property(nonatomic, copy) NSString *version;
@property(nonatomic) NSUInteger generation;
@end

@implementation EagleUpdate
- (void)begin:(BOOL)install {
    if (self.state == Checking || self.state == Installing) return;
    if (install && self.state != Available) return;
    if (!self.controller) {
        SPUStandardUpdaterController *controller =
            [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO
              updaterDelegate:self userDriverDelegate:nil];
        NSError *error = nil;
        if (![controller.updater startUpdater:&error]) {
            NSLog(@"Eagle updater configuration failed (%ld)", (long)error.code);
            self.state = Failed;
            return;
        }
        self.controller = controller;
    }
    SPUUpdater *updater = self.controller.updater;
    // A pending network request may outlive our UI timeout.
    if (updater.sessionInProgress) return;
    self.version = nil;
    if (install) {
        self.state = Installing;
        [updater checkForUpdates];
        return;
    }
    self.state = Checking;
    NSUInteger request = ++_generation;
    [updater checkForUpdateInformation];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (request == self.generation && self.state == Checking) self.state = Failed;
    });
}

- (void)updater:(SPUUpdater *)updater didFindValidUpdate:(SUAppcastItem *)item {
    self.version = item.displayVersionString;
}

- (void)updater:(SPUUpdater *)updater didFinishUpdateCycleForUpdateCheck:(SPUUpdateCheck)check
          error:(NSError *)error {
    if (error.code == SUNoUpdateError) {
        self.state = Current;
    } else if (error && error.code != SUInstallationCanceledError &&
               !([error.domain isEqual:NSURLErrorDomain] && error.code == NSURLErrorCancelled)) {
        NSLog(@"Eagle updater failed (%@ %ld)", error.domain, (long)error.code);
        self.state = Failed;
    } else if (check == SPUUpdateCheckUpdateInformation) {
        self.state = self.version.length ? Available : Current;
    } else {
        self.state = Idle;
    }
}
@end

static EagleUpdate *bridge;

static void StartUpdate(BOOL install) {
    if (!NSThread.isMainThread) {
        dispatch_async(dispatch_get_main_queue(), ^{ StartUpdate(install); });
        return;
    }
    @try {
        if (!bridge) bridge = [EagleUpdate new];
        [bridge begin:install];
    } @catch (NSException *exception) {
        NSLog(@"Eagle updater unavailable (%@)", exception.name);
        bridge.state = Failed;
    }
}

void EagleUpdateCheck(void) { StartUpdate(NO); }
void EagleUpdateInstall(void) { StartUpdate(YES); }
int EagleUpdateState(void) { return bridge.state; }
const char *EagleUpdateVersion(void) { return bridge.version.UTF8String ?: ""; }
