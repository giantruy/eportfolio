# Makes a depth map for one image with MiDaS-small (https://github.com/isl-org/MiDaS/releases/download/v2_1/model-small.onnx, saved as midas.onnx next to this script).
# usage: python make-depth.py assets/img/overview.jpg assets/img/depth/overview.png   (needs: pip install onnxruntime opencv-python-headless)
import sys, numpy as np, cv2, onnxruntime as ort
src, out = sys.argv[1], sys.argv[2]
s = ort.InferenceSession('midas.onnx')
im = cv2.imread(src); h, w = im.shape[:2]
rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float32)/255
x = cv2.resize(rgb, (256,256), interpolation=cv2.INTER_CUBIC)
x = (x-[0.485,0.456,0.406])/[0.229,0.224,0.225]
d = s.run(None, {'0': x.transpose(2,0,1)[None].astype(np.float32)})[0][0]
d = cv2.resize(d, (w,h), interpolation=cv2.INTER_CUBIC)
lo, hi = np.percentile(d,1), np.percentile(d,99)
d = np.clip((d-lo)/(hi-lo),0,1).astype(np.float32)   # 1 = near
# guided filter (edge-aware) using the photo as guide
def box(a,r): return cv2.boxFilter(a,-1,(2*r+1,2*r+1))
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)/255
r, eps = max(4,w//100), 1e-3
mg, md = box(g,r), box(d,r)
cov = box(g*d,r)-mg*md; var = box(g*g,r)-mg*mg
a = cov/(var+eps); b = md-a*mg
d = np.clip(box(a,r)*g+box(b,r),0,1)
d = cv2.GaussianBlur(d,(0,0),1.2)
cv2.imwrite(out, (d*255).astype(np.uint8))
