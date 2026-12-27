#pragma once
// Headless Mesa on a Windows machine with WSL, no display or SteamVR.
#include <cstdlib>
extern "C" {
 void* eglGetDisplay(void*);
 unsigned eglInitialize(void*,int*,int*);
 unsigned eglBindAPI(unsigned);
 unsigned eglChooseConfig(void*,const int*,void**,int,int*);
 void* eglCreatePbufferSurface(void*,void*,const int*);
 void* eglCreateContext(void*,void*,void*,const int*);
 unsigned eglMakeCurrent(void*,void*,void*,void*);
}
void offscreenGL(int width,int height){
 setenv("EGL_PLATFORM","surfaceless",1);
 auto d=eglGetDisplay(nullptr);
 require(d&&eglInitialize(d,nullptr,nullptr)&&eglBindAPI(0x30a2),"initialize EGL/OpenGL");
 // 8 bit RGB, 24 bit depth, pbuffer, desktop OpenGL.
 const int attrs[]={0x3024,8,0x3023,8,0x3022,8,0x3025,24,0x3033,1,0x3040,8,0x3038};
 void* cfg=nullptr;int n=0;
 require(eglChooseConfig(d,attrs,&cfg,1,&n)&&n==1,"config");
 const int size[]={0x3057,width,0x3056,height,0x3038};
 auto surface=eglCreatePbufferSurface(d,cfg,size);
 auto ctx=eglCreateContext(d,cfg,nullptr,nullptr);
 require(surface&&ctx&&eglMakeCurrent(d,surface,surface,ctx),"offscreen context");
}
