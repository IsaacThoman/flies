// UIKit's side of NativeVoiceOverBridge. Main thread only.
#pragma once
#import <Foundation/Foundation.h>

@class JSHost, UIViewController, DisplayTarget;
@protocol UIFocusEnvironment;

@interface VoiceOverBridge : NSObject
@property(nonatomic, readonly) id<UIFocusEnvironment> preferredFocus;
- (instancetype)initWithHost:(JSHost *)host controller:(UIViewController *)controller display:(DisplayTarget *)display;
- (void)refresh;
- (void)publish:(NSDictionary *)screen announcement:(NSString *)announcement adjustedId:(NSString *)adjustedId focusEcho:(BOOL)focusEcho;
- (BOOL)escape;
@end
