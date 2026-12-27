// Diagnostic for the stock Chalet collision sample only. No user scans or XR poses.
#include "Recast.h"
#include "DetourNavMesh.h"
#include "DetourNavMeshBuilder.h"
#include "DetourNavMeshQuery.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

using V=std::array<float,3>;
static void require(bool ok,const char* msg) {
    if(!ok){std::fprintf(stderr,"Failed: %s\n",msg);std::exit(2);}
}
static V sub(V a,V b){return {a[0]-b[0],a[1]-b[1],a[2]-b[2]};}
static V cross(V a,V b){return {a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]};}
static float dot(V a,V b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
static float distance(V a,V b){V d=sub(a,b);return std::sqrt(dot(d,d));}
static bool blocked(V eye,V target,const std::vector<V>& points,const std::vector<int>& faces){
    const V d=sub(target,eye);
    for(size_t i=0;i<faces.size();i+=3){
        V a=points[faces[i]], e=sub(points[faces[i+1]],a), f=sub(points[faces[i+2]],a);
        V h=cross(d,f);
        float det=dot(e,h);
        if(std::fabs(det)<1e-8f)continue;
        V s=sub(eye,a);
        float u=dot(s,h)/det;
        if(u<0 || u>1)continue;
        V q=cross(s,e);
        float v=dot(d,q)/det;
        if(v<0 || u+v>1)continue;
        float t=dot(f,q)/det;
        if(t>0.01f && t<0.99f)return true;
    }
    return false;
}
int main(){
    static_assert(sizeof(V)==12 && sizeof(int)==4);
    int nv=0,nt=0;
    require(std::fread(&nv,4,1,stdin)==1&&nv==56017,"point count");
    require(std::fread(&nt,4,1,stdin)==1&&nt==113050,"face count");
    std::vector<V> points(nv);
    std::vector<int> faces(3*nt);
    require(std::fread(points.data(),12,nv,stdin)==size_t(nv),"points");
    require(std::fread(faces.data(),12,nt,stdin)==size_t(nt),"indices");
    for(int id:faces)require(id>=0&&id<nv,"index bounds");
    const float* verts=points[0].data();
    const float height=0.36f,radius=0.16f,climb=0.08f;
    const float cs=.05f,ch=.02f;
    const int h=int(std::ceil(height/ch)),r=int(std::ceil(radius/cs)),step=int(std::floor(climb/ch));
    rcContext ctx(false);
    float lo[3],hi[3];int w,d;
    rcCalcBounds(verts,nv,lo,hi);
    rcCalcGridSize(lo,hi,cs,&w,&d);
    require(w>0 && w<1024 && d>0 && d<1024,"grid");
    rcHeightfield solid;
    require(rcCreateHeightfield(&ctx,solid,w,d,lo,hi,cs,ch),"grid build");
    std::vector<unsigned char> areas(nt);
    rcMarkWalkableTriangles(&ctx,35,verts,nv,faces.data(),nt,areas.data());
    require(rcRasterizeTriangles(&ctx,verts,nv,faces.data(),areas.data(),nt,solid,step),"raster");
    rcFilterLowHangingWalkableObstacles(&ctx,step,solid);
    rcFilterLedgeSpans(&ctx,h,step,solid);
    rcFilterWalkableLowHeightSpans(&ctx,h,solid);
    rcCompactHeightfield compact;
    require(rcBuildCompactHeightfield(&ctx,h,step,solid,compact),"compact");
    require(rcErodeWalkableArea(&ctx,r,compact),"erosion");
    require(rcBuildDistanceField(&ctx,compact),"distance");
    require(rcBuildRegions(&ctx,compact,0,64,400),"regions");
    rcContourSet contours;
    require(rcBuildContours(&ctx,compact,1.3f,40,contours),"contours");
    rcPolyMesh mesh;
    require(rcBuildPolyMesh(&ctx,contours,6,mesh)&&mesh.npolys>0,"polygons");
    std::fill_n(mesh.flags,mesh.npolys,1);
    dtNavMeshCreateParams p{};
    p.verts=mesh.verts;p.vertCount=mesh.nverts;p.polys=mesh.polys;
    p.polyAreas=mesh.areas;p.polyFlags=mesh.flags;p.polyCount=mesh.npolys;p.nvp=mesh.nvp;
    p.walkableHeight=height;p.walkableRadius=radius;p.walkableClimb=climb;
    rcVcopy(p.bmin,mesh.bmin);rcVcopy(p.bmax,mesh.bmax);
    p.cs=cs;p.ch=ch;p.buildBvTree=true;
    unsigned char* data=nullptr; int bytes=0;
    require(dtCreateNavMeshData(&p,&data,&bytes),"Detour data");
    dtNavMesh nav;
    require(dtStatusSucceed(nav.init(data,bytes,DT_TILE_FREE_DATA)),"Detour init");
    dtNavMeshQuery query;
    require(dtStatusSucceed(query.init(&nav,4096)),"query");
    const dtMeshTile* tile=nav.getTileAt(0,0,0);
    require(tile!=nullptr,"tile");
    auto base=nav.getPolyRefBase(tile);
    std::vector<V> centres(mesh.npolys);
    for(int i=0;i<mesh.npolys;i++){
        const dtPoly& poly=tile->polys[i];
        for(int j=0;j<poly.vertCount;j++)for(int k=0;k<3;k++)
            centres[i][k]+=tile->verts[poly.verts[j]*3+k]/poly.vertCount;
    }
    std::printf("Recast: %d polygons, Detour data %d bytes\n",mesh.npolys,bytes);
    dtQueryFilter filter;
    for(int i=0;i<mesh.npolys;i++)for(int j=i+1;j<mesh.npolys;j++){
        V a=centres[i],b=centres[j];
        const float direct=distance(a,b);
        if(std::fabs(a[1])>.15f||std::fabs(b[1])>.15f||direct<3 ||direct>7)continue;
        dtPolyRef path[512];int length=0;
        dtStatus st=query.findPath(base|i,base|j,a.data(),b.data(),&filter,path,&length,512);
        if(dtStatusFailed(st)||length<3||path[length-1]!=(base|j))continue;
        std::array<V,512> turns;int n=0;
        st=query.findStraightPath(a.data(),b.data(),path,length,turns[0].data(),nullptr,nullptr,&n,512);
        if(dtStatusFailed(st)||dtStatusDetail(st,DT_BUFFER_TOO_SMALL)||n<3)continue;
        float travel=0;
        for(int k=1;k<n;k++)travel+=distance(turns[k-1],turns[k]);
        if(travel<direct*1.15f||travel>direct*2.5f)continue;
        V eye=a; eye[1]+=1.6f;
        V dog=b; dog[1]+=.30f;
        if(!blocked(eye,dog,points,faces))continue;
        V near=a;near[1]+=.3f;
        if(blocked(eye,near,points,faces))continue;
        std::printf("PASS selected example: direct %.2f, route %.2f model units, %d interior bends, clear near, blocked at destination\n",direct,travel,n-2);
        return 0;
    }
    std::fprintf(stderr,"No complete path matching the occlusion test\n");
    return 3;
}
