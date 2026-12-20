import re,subprocess,sys,random,concurrent.futures as cf
mv=re.findall(r'([BR]) (\d+)-(\d+)',open('/tmp/an/game.txt').read())
class P:
    def __init__(s,b):
        s.p=subprocess.Popen([b],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
    def c(s,l):
        s.p.stdin.write(l+"\n"); s.p.stdin.flush()
        out=[]
        while True:
            x=s.p.stdout.readline()
            if x.strip()=="" and out: break
            if x=="": break
            out.append(x.rstrip())
        return "\n".join(out)
    def close(s):
        try: s.p.stdin.write("quit\n"); s.p.stdin.flush()
        except: pass
        s.p.kill()
def game(args):
    k,seed,red,blue,horizon=args
    R,B=P(red[0]),P(blue[0])
    for e,o in ((R,red),(B,blue)):
        e.c("newgame 20 24 0 1")
        for x,y in [(int(m[1])-1,int(m[2])-1) for m in mv[:k]]: e.c(f"play {x} {y}")
        e.c("set threads 1")
        for s in o[1:]: e.c(s)
        e.c(f"set seed {seed}")
    turn=int(R.c("turn").lstrip("= "))
    for i in range(horizon):
        e=R if turn==2 else B
        r=e.c("bestmove")
        try: x,y=map(int,r.lstrip("= ").split())
        except: break
        R.c(f"play {x} {y}"); B.c(f"play {x} {y}")
        turn=3-turn
    sc=R.c("score").lstrip("= ").split()
    R.close();B.close()
    return int(sc[1])-int(sc[0])  # red - blue
if __name__=="__main__":
    pass
