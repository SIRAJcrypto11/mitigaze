
import io, base64, json, hashlib, datetime, urllib.request, random
from PIL import Image
def jpeg(w,h,app=None, seed=1):
    random.seed(seed)
    im=Image.new("RGB",(w,h)); px=im.load()
    for y in range(0,h,4):
        for x in range(0,w,4):
            c=((x//3)%256,(y//3)%256,(x*y//500+random.randint(0,6))%256)
            for dy in range(4):
                for dx in range(4):
                    if x+dx<w and y+dy<h: px[x+dx,y+dy]=c
    b=io.BytesIO(); im.save(b,"JPEG",quality=60); d=b.getvalue()
    if app:
        seg=b"http://ns.adobe.com/xap/1.0/\x00"+app
        d=d[:2]+b"\xff\xe1"+(len(seg)+2).to_bytes(2,"big")+seg+d[2:]
    return d
now=datetime.datetime.utcnow().isoformat()+"Z"
def call(d, att):
    body=json.dumps({"photo":"data:image/jpeg;base64,"+base64.b64encode(d).decode(),"photo_attestation":att,"lat":-3.8,"lon":102.26}).encode()
    req=urllib.request.Request("https://mitigaze-api.snishop.workers.dev/api/v2/photo/verify-preview",data=body,headers={"Content-Type":"application/json","Origin":"https://mitigaze.pages.dev","User-Agent":"mitigaze-qa"})
    try: return json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e: return {"err":e.code,"b":e.read().decode()[:300]}
ai=jpeg(1024,1024,b'<x:xmpmeta><rdf:Description xmp:CreatorTool="Midjourney v6" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>',2)

import sys
API="https://mitigaze-api.snishop.workers.dev"
H={"Content-Type":"application/json","Origin":"https://mitigaze.pages.dev","User-Agent":"mitigaze-qa"}
def req(method,path,body=None,tok=None):
    h=dict(H); 
    if tok: h["Authorization"]="Bearer "+tok
    r=urllib.request.Request(API+path,data=json.dumps(body).encode() if body is not None else None,headers=h,method=method)
    try:
        x=urllib.request.urlopen(r); return x.status, x.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
out={}
live=jpeg(960,720,None,3)
r1=call(ai,{"source":"live_camera","captured_at":now,"liveness_delta":1.2,"sha256":hashlib.sha256(ai).hexdigest()})
r2=call(live,{"source":"live_camera","captured_at":now,"liveness_delta":2.4,"width":960,"height":720,"camera_label":"camera2 0, facing back","sha256":hashlib.sha256(live).hexdigest(),"gps_at_capture":{"lat":-3.801,"lon":102.262}})
old=(datetime.datetime.utcnow()-datetime.timedelta(minutes=40)).isoformat()+"Z"
r3=call(jpeg(960,720,None,5),{"source":"device_camera_input","captured_at":now,"file_last_modified":old})
for name,r in (("ai_marker_dry_run",r1),("live_camera_dry_run",r2),("old_gallery_file_dry_run",r3)):
    out[name]={"status":r.get("status"),"score":r.get("score"),"saved":r.get("saved"),"reasons":r.get("reasons"),"signals":[(s["key"],s["outcome"],s["delta"],s["detail"]) for s in r.get("signals",[])]}
    print(name, r.get("status"), r.get("score"), "saved=",r.get("saved"), r.get("reasons"))
# moderation: real report with AI-marker photo must be held off the public map
code=open("/workspace/mitigaze-qa/.staff_code").read().strip()
st,b=req("POST","/api/v1/auth/demo-login",{"role":"official","code":code}); tok=json.loads(b)["access_token"]
ai2=jpeg(1024,1024,b'<x:xmpmeta xmp:CreatorTool="Stable Diffusion XL" />',7)
st,b=req("POST","/api/v2/reports",{"lat":-3.7956,"lon":102.2592,"type":"banjir","description":"QA v3.3 uji foto AI (otomatis, akan ditolak petugas)","client_id":"qa33-"+str(random.random()),"photo":"data:image/jpeg;base64,"+base64.b64encode(ai2).decode(),"photo_attestation":{"source":"live_camera","captured_at":now,"liveness_delta":0.9,"sha256":hashlib.sha256(ai2).hexdigest()}})
rep=json.loads(b); rid=rep.get("id")
print("ai report", st, rid, rep.get("photo_auth_status"), rep.get("photo_auth_score"), "public_visible=",rep.get("public_visible"))
st,b=req("GET","/api/v2/reports"); ids=[f["id"] for f in json.loads(b)["features"]]
print("in public map list:", rid in ids)
st1,_=req("GET","/api/v2/reports/%s/photo"%rid); st2,b2=req("GET","/api/v2/reports/%s/photo"%rid,tok=tok)
print("photo public:",st1,"staff:",st2,len(b2))
out["ai_report"]={"id":rid,"status":rep.get("photo_auth_status"),"score":rep.get("photo_auth_score"),"public_visible":rep.get("public_visible"),"in_public_list":rid in ids,"photo_public_http":st1,"photo_staff_http":st2}
st,b=req("PATCH","/api/v3/reports/"+rid,{"action":"reject","note":"QA v3.3 uji foto AI - dibersihkan"},tok)
print("reject ai report", st, json.loads(b).get("status"))
st,b=req("GET","/api/v3/reports",tok=tok); items={i["id"]:i for i in json.loads(b)["items"]}
for k,v in items.items():
    if "QA v3.3" in (v.get("description") or ""): print("qa report", k[:8], v["status"], v["public_visible"], v.get("photo_auth_status"))
json.dump(out,open("/workspace/mitigaze-qa/v33-forensics.json","w"),indent=1)
