// The Siri Remote as the game sees it (packages/contracts/src/remote.ts): physical buttons as
// keydown and keyup with repeats, touch-surface swipes as arrow taps tagged with code "Swipe",
// and the finger on the touch surface as remotetouch.
// Main thread only.
#pragma once
#import <UIKit/UIKit.h>

@class JSHost;

@interface Remote : NSObject
- (instancetype)initWithHost:(JSHost *)host;

/** While the system's keyboard is up the remote is its: the game gets nothing, and what it was
 *  holding is let go as the keyboard comes up. */
@property(nonatomic) BOOL muted;
/** VoiceOver takes navigation and activation, independently of the system keyboard. */
@property(nonatomic) BOOL voiceOver;

/** UIKit presses. Each returns the presses the game didn't take, for the responder chain:
 *  Back at the root of the game, and buttons the game has no key for. */
- (NSSet<UIPress *> *)pressesBegan:(NSSet<UIPress *> *)presses;
- (NSSet<UIPress *> *)pressesEnded:(NSSet<UIPress *> *)presses;

/** A finger landed on or left the touch surface (UIKit touches). */
- (void)touching:(BOOL)touching;

/** A touch-surface swipe (UISwipeGestureRecognizer): arrow keydown/keyup with code "Swipe",
 *  distinct from physical ring clicks and 1st-gen edge taps arriving via pressesBegan. */
- (void)swipe:(NSString *)key;
/** Scripted input: the same paths as the remote's. */
- (void)scriptedPress:(NSString *)key holdMs:(double)ms;
- (void)touchAtX:(float)x y:(float)y touching:(BOOL)touching;
@end
