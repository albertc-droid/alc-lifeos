// Buddy (v1.37.0): asks iOS for up to 120 frames a second on React Native's own animation loops.
//
// React Native steps its Animated animations (native driver) and its animation backend on a CADisplayLink that asks
// for no frame rate (RCTNativeAnimatedNodesManager.mm, RCTScheduler.mm). On a ProMotion iPhone such a link isn't
// promised more than 60 a second, while the keyboard and the rest of iOS move at 120, so Buddy's sheets, menus and
// the tab pill moved half as often as the screen beside them. React Native comes prebuilt, so its files can't be
// patched; instead, when either of those two loops makes its display link, the link is asked for 80 to 120 frames a
// second. Every other display link is left exactly as it was. The app's Info.plist already allows more than 60
// (CADisableMinimumFrameDurationOnPhone, set by Expo).

#import <Foundation/Foundation.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/runtime.h>

@interface BuddyFrameRate : NSObject
@end

typedef CADisplayLink *_Nullable (*BuddyMakeLinkIMP)(id, SEL, id, SEL);
static BuddyMakeLinkIMP buddyOriginalMakeLink = NULL;

static BOOL BuddyIsReactAnimationLoop(id target)
{
  if (target == nil) {
    return NO;
  }
  NSString *name = NSStringFromClass([target class]);
  return [name isEqualToString:@"RCTNativeAnimatedNodesManager"] ||
      [name isEqualToString:@"RCTAnimationChoreographerDisplayLinkTarget"];
}

static CADisplayLink *_Nullable BuddyMakeLink(id self, SEL _cmd, id target, SEL selector)
{
  CADisplayLink *link = buddyOriginalMakeLink(self, _cmd, target, selector);
  if (link != nil && BuddyIsReactAnimationLoop(target)) {
    if (@available(iOS 15.0, *)) {
      link.preferredFrameRateRange = CAFrameRateRangeMake(80, 120, 120);
    }
    NSLog(@"[BuddyMotion] 120 Hz asked for %@", NSStringFromClass([target class]));
  }
  return link;
}

@implementation BuddyFrameRate

+ (void)load
{
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    Method method = class_getClassMethod([CADisplayLink class], @selector(displayLinkWithTarget:selector:));
    if (method == NULL) {
      NSLog(@"[BuddyMotion] frame-rate hook not installed (no displayLinkWithTarget:selector:)");
      return;
    }
    buddyOriginalMakeLink = (BuddyMakeLinkIMP)method_setImplementation(method, (IMP)BuddyMakeLink);
    NSLog(@"[BuddyMotion] frame-rate hook installed");
  });
}

@end
