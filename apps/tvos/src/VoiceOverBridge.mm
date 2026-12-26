#import "VoiceOverBridge.h"
#import "JSHost.h"
#import "Remote.h"
#import <UIKit/UIKit.h>

// Exploration reads the ordered accessibility elements. Navigation follows
// the tvOS focus engine, which needs those same objects as geometric items.
@interface FlyControl : UIAccessibilityElement <UIFocusItem>
@property(nonatomic, weak) VoiceOverBridge *bridge;
@property(nonatomic, weak) CALayer *canvas;
@property(nonatomic) CGRect unitFrame;
@property(nonatomic) BOOL activates;
@end

@interface FlyControls : UIView
@end

@implementation FlyControls

- (NSArray<id<UIFocusItem>> *)focusItemsInRect:(CGRect)rect {
  NSMutableArray *items = [NSMutableArray array];
  for (FlyControl *control in self.accessibilityElements) {
    if (control.canBecomeFocused && CGRectIntersectsRect(rect, control.frame)) [items addObject:control];
  }
  return items;
}

@end

@interface VoiceOverBridge ()
- (BOOL)send:(NSString *)action from:(FlyControl *)control;
@end

@implementation FlyControl

// The drawable can switch from 640x480 to the UI composite after the first
// snapshot. Use the layer's actual stretch or letterbox transform at read time.
- (CGRect)frame {
  CALayer *canvas = self.canvas;
  UIView *view = self.accessibilityContainer;
  if (!canvas || !view) return CGRectZero;
  CGSize size = canvas.bounds.size;
  CGRect rect = CGRectApplyAffineTransform(self.unitFrame, CGAffineTransformMakeScale(size.width, size.height));
  CGRect local = [canvas convertRect:rect toLayer:view.layer];
  return CGRectIntersection(local, view.bounds);
}

- (CGRect)accessibilityFrame {
  UIView *view = self.accessibilityContainer;
  return view ? UIAccessibilityConvertFrameToScreenCoordinates(self.frame, view) : CGRectZero;
}
- (UIResponder *)nextResponder { return self.accessibilityContainer; }
- (BOOL)canBecomeFocused { return !(self.accessibilityTraits & UIAccessibilityTraitNotEnabled); }
- (id<UIFocusEnvironment>)parentFocusEnvironment { return self.accessibilityContainer; }
- (NSArray<id<UIFocusEnvironment>> *)preferredFocusEnvironments { return @[]; }
- (id<UIFocusItemContainer>)focusItemContainer { return nil; }
- (void)setNeedsFocusUpdate { [[UIFocusSystem focusSystemForEnvironment:self] requestFocusUpdateToEnvironment:self]; }
- (void)updateFocusIfNeeded { [[UIFocusSystem focusSystemForEnvironment:self] updateFocusIfNeeded]; }
- (BOOL)shouldUpdateFocusInContext:(UIFocusUpdateContext *)context { return YES; }
- (UIFocusSoundIdentifier)soundIdentifierForFocusUpdateInContext:(UIFocusUpdateContext *)context { return UIFocusSoundIdentifierNone; }
- (void)didUpdateFocusInContext:(UIFocusUpdateContext *)context withAnimationCoordinator:(UIFocusAnimationCoordinator *)coordinator {
  if (context.nextFocusedItem == self) [self.bridge send:@"focus" from:self];
}

- (BOOL)accessibilityActivate {
  return self.activates && [self.bridge send:@"activate" from:self];
}
- (void)accessibilityIncrement { [self.bridge send:@"increment" from:self]; }
- (void)accessibilityDecrement { [self.bridge send:@"decrement" from:self]; }
- (BOOL)accessibilityPerformEscape { return [self.bridge send:@"escape" from:self]; }
- (void)accessibilityElementDidBecomeFocused {
  [super accessibilityElementDidBecomeFocused];
  [self.bridge send:@"focus" from:self];
}

@end

static UIAccessibilityTraits Traits(NSDictionary *item) {
  NSString *kind = item[@"kind"];
  UIAccessibilityTraits traits;
  if ([kind isEqual:@"heading"]) traits = UIAccessibilityTraitHeader | UIAccessibilityTraitStaticText;
  else if ([kind isEqual:@"text"] || [kind isEqual:@"meter"]) traits = UIAccessibilityTraitStaticText;
  else if ([kind isEqual:@"slider"] || [kind isEqual:@"choice"]) traits = UIAccessibilityTraitAdjustable;
  else if ([kind isEqual:@"switch"]) traits = UIAccessibilityTraitButton | UIAccessibilityTraitToggleButton;
  else traits = UIAccessibilityTraitButton;
  if ([item[@"selected"] boolValue]) traits |= UIAccessibilityTraitSelected;
  if ([item[@"disabled"] boolValue]) traits |= UIAccessibilityTraitNotEnabled;
  return traits;
}

@implementation VoiceOverBridge {
  __weak JSHost *_host;
  __weak UIViewController *_controller;
  __weak DisplayTarget *_display;
  BOOL _running, _needsFocus;
  NSUInteger _session, _surface;
  FlyControls *_view;
  NSDictionary<NSString *, FlyControl *> *_controls;
  __weak FlyControl *_preferred, *_focused;
}

- (instancetype)initWithHost:(JSHost *)host controller:(UIViewController *)controller display:(DisplayTarget *)display {
  if ((self = [super init])) {
    _host = host;
    _controller = controller;
    _display = display;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(statusChanged:)
        name:UIAccessibilityVoiceOverStatusDidChangeNotification object:nil];
    [self refresh];
  }
  return self;
}

- (void)statusChanged:(NSNotification *)note { [self refresh]; }

// A reader can be on a passive value (for example the Trace) while the
// game still has a tool selected. Return to that value after a system sheet.
- (id<UIFocusEnvironment>)preferredFocus { return _focused.canBecomeFocused ? _focused : _preferred; }

// Don't pull focus or announce through a system sheet or over the native keyboard.
- (BOOL)inFront {
  return _running && _controller.view.window && !_controller.presentedViewController &&
      !_host.remote.muted && UIApplication.sharedApplication.applicationState == UIApplicationStateActive;
}

- (void)refresh {
  BOOL running = UIAccessibilityIsVoiceOverRunning();
  if (_running != running) {
    _running = running;
    JSHost *host = _host;
    host.remote.voiceOver = running;
    NSUInteger session = running ? ++_session : 0;
    if (!running) {
      [_view removeFromSuperview];
      _view = nil;
      _controls = nil;
      _preferred = _focused = nil;
      _needsFocus = NO;
    }
    [host perform:^(JSGlobalContextRef ctx) {
      JSValueRef arg = JSValueMakeNumber(ctx, session);
      [host callHost:"voiceOver" args:&arg count:1];
    }];
  }
  if (_needsFocus && [self inFront]) {
    _needsFocus = NO;
    [_controller setNeedsFocusUpdate];
    UIAccessibilityPostNotification(UIAccessibilityScreenChangedNotification, self.preferredFocus);
  }
}

- (void)publish:(NSDictionary *)screen announcement:(NSString *)announcement adjustedId:(NSString *)adjustedId focusEcho:(BOOL)focusEcho {
  if (!_running || [screen[@"session"] unsignedIntegerValue] != _session) return;
  NSUInteger surface = [screen[@"surface"] unsignedIntegerValue];
  CGFloat width = [screen[@"width"] doubleValue], height = [screen[@"height"] doubleValue];
  if (width <= 0 || height <= 0) return;
  BOOL changed = !_controls || _surface != surface;
  NSMutableDictionary<NSString *, FlyControl *> *controls = [NSMutableDictionary dictionary];
  NSMutableArray<FlyControl *> *order = [NSMutableArray array];
  if (!_view) {
    UIView *game = _controller.view;
    _view = [[FlyControls alloc] initWithFrame:game.bounds];
    _view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    _view.opaque = NO;
    _view.isAccessibilityElement = NO;
    [game addSubview:_view];
  }
  FlyControl *first = nil;
  BOOL wasEnabled = _focused.canBecomeFocused;
  BOOL adjusted = NO;
  for (NSDictionary *item in screen[@"items"]) {
    NSString *identifier = item[@"id"];
    FlyControl *control = changed ? nil : _controls[identifier];
    if (!control) {
      control = [[FlyControl alloc] initWithAccessibilityContainer:_view];
      control.bridge = self;
      control.canvas = _display.layer;
      control.isAccessibilityElement = YES;
      control.accessibilityIdentifier = identifier;
    }
    NSDictionary *box = item[@"bounds"];
    control.unitFrame = CGRectMake([box[@"x"] doubleValue] / width, [box[@"y"] doubleValue] / height,
                                   [box[@"w"] doubleValue] / width, [box[@"h"] doubleValue] / height);
    if (control == _focused && [identifier isEqual:adjustedId] &&
        ![control.accessibilityValue isEqual:item[@"value"]]) adjusted = YES;
    control.accessibilityLabel = item[@"name"];
    control.accessibilityValue = item[@"value"];
    control.accessibilityHint = item[@"hint"];
    control.accessibilityTraits = Traits(item);
    control.activates = (control.accessibilityTraits & UIAccessibilityTraitButton) || [item[@"activates"] boolValue];
    if (!first && !(control.accessibilityTraits & (UIAccessibilityTraitNotEnabled | UIAccessibilityTraitStaticText))) first = control;
    controls[identifier] = control;
    [order addObject:control];
  }
  FlyControl *preferred = controls[screen[@"focus"]];
  if (!preferred || (preferred.accessibilityTraits & UIAccessibilityTraitNotEnabled)) preferred = first ?: order.firstObject;
  BOOL lost = _focused && (controls[_focused.accessibilityIdentifier] != _focused ||
                           (wasEnabled && !_focused.canBecomeFocused));
  // A reply to an earlier focus move can arrive after the reader has moved on.
  BOOL moved = !focusEcho && preferred != _preferred && preferred != _focused;
  BOOL reordered = ![_view.accessibilityElements isEqualToArray:order];
  _surface = surface;
  _controls = controls;
  _preferred = preferred;
  if (lost || moved) _focused = nil;
  _view.accessibilityViewIsModal = [screen[@"modal"] boolValue];
  if (reordered) _view.accessibilityElements = order;
  if (![self inFront]) { _needsFocus = YES; return; }
  // Value refreshes keep the same elements and leave the reading cursor alone.
  // An adjustment returns asynchronously, after UIKit first asked for its value.
  if (changed || _needsFocus || lost || moved) {
    [_controller setNeedsFocusUpdate];
    UIAccessibilityPostNotification(changed || _needsFocus ? UIAccessibilityScreenChangedNotification : UIAccessibilityLayoutChangedNotification, self.preferredFocus);
  } else if (adjusted && _focused) UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification, _focused);
  else if (reordered) UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification, nil);
  _needsFocus = NO;
  if (announcement.length) UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification, announcement);
}

- (BOOL)escape { return [self send:@"escape" from:nil]; }

- (BOOL)send:(NSString *)action from:(FlyControl *)control {
  JSHost *host = _host;
  if (![self inFront] || !_controls || (control && _controls[control.accessibilityIdentifier] != control)) return NO;
  NSString *identifier = control.accessibilityIdentifier ?: @"";
  if ([action isEqual:@"escape"]) {
    if (host.atRoot) return NO;  // tvOS takes Back at the root.
  } else {
    if ([action isEqual:@"focus"]) {
      if (_focused == control) return YES;
      _focused = control;
    }
    if (!identifier.length || (control.accessibilityTraits & UIAccessibilityTraitNotEnabled)) return NO;
    if ([action isEqual:@"increment"] || [action isEqual:@"decrement"]) {
      if (!(control.accessibilityTraits & UIAccessibilityTraitAdjustable)) return NO;
    }
  }
  NSUInteger surface = _surface;
  [host perform:^(JSGlobalContextRef ctx) {
    JSValueRef args[] = { JSValueMakeNumber(ctx, surface), JSStringValue(ctx, identifier), JSStringValue(ctx, action) };
    [host callHost:"voiceOverCommand" args:args count:3];
  }];
  return YES;
}

@end
