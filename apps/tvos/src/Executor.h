// Runs the command stream (../runtime/ops.ts): WebGL 2 on OpenGL ES 3.0, and 2D canvases on
// CoreGraphics. Everything here happens on one thread, the one that owns the GL context.
#pragma once
#import "Host.h"
#import <OpenGLES/EAGL.h>
#import <OpenGLES/ES3/gl.h>
#import <OpenGLES/ES3/glext.h>
#include <array>
#include <deque>

/** A 2D canvas's pixels: premultiplied RGBA8, rows top to bottom. */
struct CanvasBitmap {
  int width = 0, height = 0;
  size_t stride = 0;
  const uint8_t *data = nullptr;
};

class Canvas2D;

class Executor {
 public:
  Executor(DisplayTarget *display, bool gpuTiming, bool checkErrors, bool deferReads, int32_t *fencesDone);
  ~Executor();
  /** Creates the GL context on first use and makes it current on this thread. */
  void makeCurrent();
  /** Runs `count` command words; `frame` is the JavaScript frame they belong to. */
  void run(const int32_t *words, int count);
  /** Ends a frame's commands: records its timing (the PRESENT command presents). */
  void endFrame(uint64_t frame);
  /** A sync query (../runtime/native.ts Q): returns an NSNumber, NSString or NSArray. */
  id query(int kind, const double *args, void *out, size_t outLength);

  bool canvasBitmap(int canvas, CanvasBitmap *out);

 private:
  void runGL(int op, const int32_t *w, int words);
  void resizeDefault(int w, int h, bool antialias, bool depth, bool stencil, int overlayWidth, int overlayHeight);
  void beginOverlay(bool smooth = true);
  void present();
  void readPixels(GLint x, GLint y, GLsizei w, GLsizei h, GLenum format, GLenum type, void *dst);
  void texImage(const int32_t *w);
  bool blitTextureCopy(const int32_t *w);
  const uint8_t *payload(const int32_t *p, std::vector<uint8_t> &holder, size_t *length);
  GLuint name(int jsId) const { return jsId > 0 && (size_t)jsId < names_.size() ? names_[jsId] : 0; }
  GLuint framebuffer(int jsId) const { return jsId ? name(jsId) : overlayPass_ ? displayFBO_ : defaultFBO_; }
  void setName(int jsId, GLuint glName);
  id getParameter(GLenum pname);
  NSString *programInfo(GLuint program);
  NSString *glInfo();

  DisplayTarget *display_;
  EAGLContext *context_ = nil;
  bool gpuTiming_, checkErrors_;
  // Reads into a pixel-pack buffer are deferred (reads_): on a device, unless the launch config says otherwise.
  bool deferReads_;
  // WebGL fences, oldest first. GL signals them in order, so JavaScript only needs the newest
  // signalled one, which pollFences writes to fencesDone_ without JavaScript having to wait.
  std::deque<std::pair<int, GLsync>> fences_;
  int32_t *fencesDone_;
  void pollFences();
  int clientWait(int jsId, uint64_t timeoutNs);
  // A read into a pixel-pack buffer waits in OpenGL ES until the GPU has drawn what it reads.
  // Right after a frame's scene (the fly's eyes are drawn there) that holds this thread for the
  // GPU's whole frame, and the next frame can't start until the GPU is idle. So the pixels are
  // copied on the GPU at once, into a renderbuffer of ours, and read into the buffer only once
  // that copy has finished (pollReads); the WebGL fences made meanwhile are held until then,
  // so a fence after a read still signals after it.
  struct PendingRead { GLuint fbo, rb; GLsync copied; GLsizei width, height; GLuint pbo; GLintptr offset; int alignment; std::vector<int> fences; };
  std::deque<PendingRead> reads_;
  std::vector<std::array<GLuint, 4>> staging_;  // free copies' framebuffer, renderbuffer, width, height
  bool deferRead(GLint x, GLint y, GLsizei w, GLsizei h, GLenum format, GLenum type, GLintptr offset);
  void finishRead();
  void pollReads();
  void flushReads() { while (!reads_.empty()) finishRead(); }
  void finishReadsInto(GLuint pbo);
  int boundPixelPack_ = 0;
  int packRowLength_ = 0, packSkipPixels_ = 0, packSkipRows_ = 0;
  GLuint copyFBO_ = 0;
  GLenum defaultReadBuffer_ = GL_COLOR_ATTACHMENT0;
  std::unordered_map<int, std::array<int, 2>> rgba8Textures_;
  std::vector<GLuint> names_;
  std::unordered_map<int, GLuint> shaderTypes_;
  // The world uses its own framebuffer when the drawable also needs room for the full-size UI.
  GLuint displayFBO_ = 0, displayRB_ = 0, defaultDepthRB_ = 0;
  GLuint worldFBO_ = 0, worldColorRB_ = 0;
  int drawableWidth_ = 0, drawableHeight_ = 0;
  bool overlayPass_ = false;
  GLuint msaaFBO_ = 0, msaaColorRB_ = 0, msaaDepthRB_ = 0;
  GLuint defaultFBO_ = 0;
  int width_ = 0, height_ = 0;
  GLint worldViewport_[4] = {};
  bool firstResize_ = true;
  bool hasDepth_ = true, hasStencil_ = false;
  // Bindings, restored after presenting.
  int drawFB_ = 0, readFB_ = 0, renderbuffer_ = 0;
  bool scissorTest_ = false;
  // WebGL pixel unpacking.
  bool flipY_ = false, premultiply_ = false;
  int packAlignment_ = 4, unpackAlignment_ = 4, unpackRowLength_ = 0, unpackImageHeight_ = 0, unpackSkipPixels_ = 0, unpackSkipRows_ = 0, unpackSkipImages_ = 0;
  int boundPixelUnpack_ = 0;
  // WebGL clears new framebuffer attachments (colour 0, depth 1, stencil 0) before their first
  // use; OpenGL ES leaves them undefined. Images allocated without data are "fresh" until a
  // framebuffer they're attached to is drawn to, cleared, read or blitted.
  void markFresh(int jsId, bool fresh) { if (jsId > 0) { if ((size_t)jsId >= fresh_.size()) fresh_.resize(jsId * 2 + 64); fresh_[jsId] = fresh; } }
  bool isFresh(int jsId) const { return jsId > 0 && (size_t)jsId < fresh_.size() && fresh_[jsId]; }
  int boundTexture(GLenum target) const;
  void attach(GLenum target, GLenum attachment, int object);
  void initAttachments(int fb);
  void updatePending() { drawPending_ = drawFB_ && fbPending_.count(drawFB_); readPending_ = readFB_ && fbPending_.count(readFB_); }
  std::vector<uint8_t> fresh_;
  std::unordered_map<int, std::vector<std::pair<GLenum, int>>> fbAttachments_;
  std::unordered_map<int, bool> fbPending_;
  bool drawPending_ = false, readPending_ = false;
  int activeUnit_ = 0;
  int boundTex_[32][4] = {};
  GLboolean colorMask_[4] = { 1, 1, 1, 1 };
  GLboolean depthMask_ = 1;
  GLuint stencilMaskFront_ = 0xffffffff, stencilMaskBack_ = 0xffffffff;
  // Frame timing.
  double frameExecMs_ = 0;
  double frameCopyMs_ = 0, framePresentMs_ = 0;
  double framePresentedAt_ = 0;
  int frameWords_ = 0;
  uint64_t frameBitmapUploadBytes_ = 0;
  Canvas2D *canvas_;
};
