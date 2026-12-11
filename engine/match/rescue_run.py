import sys,json
sys.path.insert(0,'/tmp/an')
from rescue import *
def run(name,red,blue,ks,n,horizon):
    jobs=[(k,1000+i,red,blue,horizon) for k in ks for i in range(n)]
    with cf.ThreadPoolExecutor(4) as ex: res=list(ex.map(game,jobs))
    out={}
    for (k,*_),r in zip(jobs,res): out.setdefault(k,[]).append(r)
    print(name,{k:round(sum(v)/len(v),1) for k,v in out.items()},"total",round(sum(res)/len(res),2),flush=True)
if __name__=="__main__":
    spec=json.loads(sys.argv[1])
    run(spec["name"],spec["red"],spec["blue"],spec["ks"],spec["n"],spec["horizon"])
