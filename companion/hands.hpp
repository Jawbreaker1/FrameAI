#pragma once
#undef Status
#undef None
#include <onnxruntime_cxx_api.h>
#include <linux/videodev2.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <poll.h>
#include <fstream>
#include <mutex>
#include <memory>
#include <cerrno>

struct MirrorStream {
 int fd=-1;
 struct Buffer{void* ptr;size_t len;};
 vector<Buffer> mem;
 bool active=false;
 ~MirrorStream(){
  if(active){int type=V4L2_BUF_TYPE_VIDEO_CAPTURE;ioctl(fd,VIDIOC_STREAMOFF,&type);}
  for(auto b:mem)munmap(b.ptr,b.len);
  if(fd!=-1)close(fd);
 }
 void init(){
  string name;getline(ifstream("/sys/class/video4linux/video99/name"),name);
  require(name=="SteamVR","mirror");
  fd=open("/dev/video99",O_RDWR|O_NONBLOCK|O_CLOEXEC|O_NOFOLLOW);
  require(fd>=0,"open mirror");
  v4l2_format f{};f.type=V4L2_BUF_TYPE_VIDEO_CAPTURE;
  require(ioctl(fd,VIDIOC_G_FMT,&f)==0,"format");
  auto& p=f.fmt.pix;
  require(p.width==1920&&p.height==1080&&p.bytesperline==5760&&p.pixelformat==V4L2_PIX_FMT_RGB24,"unexpected RGB format");
  v4l2_requestbuffers r{};r.count=3;r.type=f.type;r.memory=V4L2_MEMORY_MMAP;
  require(ioctl(fd,VIDIOC_REQBUFS,&r)==0&&r.count>0&&r.count<=32,"reqbufs");
  for(unsigned i=0;i<r.count;i++){
   v4l2_buffer b{};b.type=f.type;b.memory=r.memory;b.index=i;
   require(ioctl(fd,VIDIOC_QUERYBUF,&b)==0&&b.length>=6220800,"query");
   auto ptr=mmap(nullptr,b.length,PROT_READ,MAP_SHARED,fd,b.m.offset);
   require(ptr!=MAP_FAILED,"mmap");
   mem.push_back({ptr,b.length});
   require(ioctl(fd,VIDIOC_QBUF,&b)==0,"qbuf");
  }
  int type=f.type;require(ioctl(fd,VIDIOC_STREAMON,&type)==0,"stream");active=true;
 }
 bool read(vector<float>& x,float& mx,float& my){
  pollfd pp{fd,POLLIN,0};if(poll(&pp,1,100)<=0)return false;
  v4l2_buffer b{};b.type=V4L2_BUF_TYPE_VIDEO_CAPTURE;b.memory=V4L2_MEMORY_MMAP;
  if(ioctl(fd,VIDIOC_DQBUF,&b)<0){if(errno==EAGAIN)return false;throw runtime_error("dqbuf");}
  require(b.index<mem.size(),"buffer index");
  const auto* rgb=(unsigned char*)mem[b.index].ptr;
  bool valid=b.bytesused>=6220800;
  int light=0,num=0,totalX=0,totalY=0;
  if(valid)for(int y=0;y<108;y++)for(int col=0;col<192;col++){
   int c=(y*10+3)*5760+(col*10+3)*3;
   for(int a=0;a<3;a++){
    int sum=rgb[c+a]+rgb[c+a+12]+rgb[c+a+23040]+rgb[c+a+23052];
    x[3*((y+42)*192+col)+a]=sum*(1.f/1020);
    light+=sum;
   }
   // Look for the robot's distinctive turquoise lights to refine the projected area.
   if(rgb[c]<115&&rgb[c+1]>200&&rgb[c+2]>200&&abs(rgb[c+1]-rgb[c+2])<36){
    totalX+=col;totalY+=y;num++;
   }
  }
  mx=my=-1;if(num>=4&&num<900){mx=float(totalX)/num;my=float(totalY)/num;}
  require(ioctl(fd,VIDIOC_QBUF,&b)==0,"requeue");
  return valid&&light>2000000;
 }
};
struct Sample{
 float px=0,py=0,fx=0,fy=0,span=0,confidence=0,mx=-1,my=-1;
 double stamp=0;
};
struct Detector {
 Ort::Env env{ORT_LOGGING_LEVEL_ERROR,"Dog"};
 Ort::SessionOptions options;
 Ort::Session sess{nullptr};
 Ort::AllocatorWithDefaultOptions allocator;
 Ort::MemoryInfo mem=Ort::MemoryInfo::CreateCpu(OrtArenaAllocator,OrtMemTypeDefault);
 vector<float> x=vector<float>(192*192*3);
 array<int64_t,4> dims{1,192,192,3};
 string input,y0,y1;
 Detector(){
  options.SetIntraOpNumThreads(1);options.SetInterOpNumThreads(1);
  options.AddConfigEntry("session.intra_op.allow_spinning","0");
  sess=Ort::Session(env,"palm.onnx",options);
  input=sess.GetInputNameAllocated(0,allocator).get();
  y0=sess.GetOutputNameAllocated(0,allocator).get();y1=sess.GetOutputNameAllocated(1,allocator).get();
 }
 void infer(Sample& s){
  const char* in=input.c_str();const char* out[]={y0.c_str(),y1.c_str()};
  auto tensor=Ort::Value::CreateTensor<float>(mem,x.data(),x.size(),dims.data(),dims.size());
  auto y=sess.Run(Ort::RunOptions{nullptr},&in,&tensor,1,out,2);
  if(y[0].GetTensorTypeAndShapeInfo().GetElementCount()==2016)swap(y[0],y[1]);
  require(y[1].GetTensorTypeAndShapeInfo().GetElementCount()==2016&&y[0].GetTensorTypeAndShapeInfo().GetElementCount()==2016*18,"palm layout");
  const float* prob=y[1].GetTensorData<float>();int i=max_element(prob,prob+2016)-prob;
  s.confidence=1/(1+expf(-prob[i]));
  const float* d=y[0].GetTensorData<float>()+18*i;
  const int cell=i<1152?i/2:(i-1152)/6, n=i<1152?24:12;
  s.px=(cell%n+.5f)*192/n+d[0];s.py=(cell/n+.5f)*192/n+d[1]-42;
  s.span=max({d[2],d[3],0.f});
  // Wrist to middle-finger base extrapolated toward the fingertips.
  s.fx=clamp(1.38f*(d[8]-d[4]),-1.10f*s.span,1.10f*s.span);
  s.fy=clamp(1.38f*(d[9]-d[5]),-1.10f*s.span,1.10f*s.span);
  if(s.span<6||s.span>130||s.px<0||s.px>=192||s.py<0||s.py>=108)s.confidence=0;
 }
};
struct Optical{
 atomic<bool> alive{true},enabled{false};
 atomic<int> frames{0},hits{0},lights{0},errors{0},blank{0},ms{0};
 atomic<double> heartbeat{0};
 Sample sample;mutex lock;thread worker;
 void enable(bool val){
  if(val)heartbeat=now();
  enabled=val;
  if(val&&!worker.joinable())worker=thread([this]{loop();});
 }
 bool active(){return alive&&enabled&&now()-heartbeat<.45;}
 ~Optical(){alive=false;if(worker.joinable())worker.join();}
 Sample latest(){lock_guard<mutex> l(lock);return sample;}
 string status(){
  char s[180];snprintf(s,sizeof s,"opt=%d samples=%d palms=%d lights=%d blank=%d errors=%d infer_ms=%d",int(active()),int(frames),int(hits),int(lights),int(blank),int(errors),int(ms));return s;
 }
 void loop(){
  try{
   Detector model;
   while(alive){
    if(!active()){usleep(45000);continue;}
    try{
     MirrorStream screen;screen.init();double last=0;
     while(active()){
      Sample s;
      if(!screen.read(model.x,s.mx,s.my)){blank++;continue;}
      if(!active()||now()-last<.069)continue;
      last=now();s.stamp=last;
      model.infer(s);ms=int((now()-last)*1000);
      if(!active())break;
      frames++;if(s.confidence>=.58)hits++;if(s.mx>=0)lights++;
      {lock_guard<mutex> l(lock);sample=s;}
     }
    }catch(const exception& e){if(++errors<3)fprintf(stderr,"mirror: %.100s\n",e.what());usleep(450000);}
    fill(model.x.begin(),model.x.end(),0);
    {lock_guard<mutex> l(lock);sample={};}
   }
  }catch(const exception& e){errors++;fprintf(stderr,"detector: %.150s\n",e.what());}
 }
};
