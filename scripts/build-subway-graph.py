import csv, json, statistics, collections, re
G='gtfs/'
stops={}
for r in csv.DictReader(open(G+'stops.txt')):
    stops[r['stop_id']]=r
parent={}
for sid,r in stops.items():
    parent[sid]= sid if r['location_type']=='1' else (r['parent_station'] or sid)
# complexes via inter-station transfers
uf={}
def find(x):
    uf.setdefault(x,x)
    while uf[x]!=x:
        uf[x]=uf[uf[x]]; x=uf[x]
    return x
def union(a,b): uf[find(a)]=find(b)
for r in csv.DictReader(open(G+'transfers.txt')):
    a=parent.get(r['from_stop_id']); b=parent.get(r['to_stop_id'])
    if a and b and a!=b: union(a,b)
# weekday midday trips
cal={r['service_id']:r for r in csv.DictReader(open(G+'calendar.txt'))}
wk=[s for s,r in cal.items() if r['monday']=='1' and r['wednesday']=='1']
print('weekday services',wk)
trips={}
for r in csv.DictReader(open(G+'trips.txt')):
    if r['service_id'] in wk: trips[r['trip_id']]=r['route_id']
RMAP={'GS':'S','FS':'S','H':'S','6X':'6','7X':'7','FX':'F','5X':'5'}
def rt(x): return RMAP.get(x,x)
seqs=collections.defaultdict(list)
def secs(t):
    h,m,s=t.split(':'); return int(h)*3600+int(m)*60+int(s)
for r in csv.DictReader(open(G+'stop_times.txt')):
    t=r['trip_id']
    if t in trips:
        seqs[t].append((int(r['stop_sequence']),parent.get(r['stop_id'],r['stop_id']),secs(r['departure_time'])))
hops=collections.defaultdict(list)
for t,sq in seqs.items():
    sq.sort()
    if not (10*3600<=sq[0][2]<=15*3600): continue
    route=rt(trips[t])
    if route=='SI': continue
    for (a,pa,ta),(b,pb,tb) in zip(sq,sq[1:]):
        ca,cb=find(pa),find(pb)
        if ca==cb: continue
        k=tuple(sorted([ca,cb]))+(route,)
        hops[k].append((tb-ta)/60)
print('edges',len(hops))
# complex info
comp=collections.defaultdict(lambda: {'names':[], 'lat':[], 'lon':[], 'lines':set()})
for sid,r in stops.items():
    if r['location_type']!='1': continue
    c=find(sid); comp[c]['names'].append(r['stop_name']); comp[c]['lat'].append(float(r['stop_lat'])); comp[c]['lon'].append(float(r['stop_lon']))
for (a,b,route),v in hops.items():
    comp[a]['lines'].add(route); comp[b]['lines'].add(route)
used=sorted(c for c in comp if comp[c]['lines'])
idx={c:i for i,c in enumerate(used)}
nodes=[]
for c in used:
    d=comp[c]
    nm=collections.Counter(d['names']).most_common(1)[0][0]
    nodes.append([nm, round(sum(d['lat'])/len(d['lat']),5), round(sum(d['lon'])/len(d['lon']),5), ''.join(sorted(d['lines'],key=lambda x:(len(x),x)))] if all(len(l)==1 for l in d['lines']) else [nm, round(sum(d['lat'])/len(d['lat']),5), round(sum(d['lon'])/len(d['lon']),5), sorted(d['lines'])])
edges=[]
for (a,b,route),v in sorted(hops.items()):
    edges.append([idx[a],idx[b],route,round(statistics.median(v)*2)/2])
out={'nodes':nodes,'edges':edges,'built':'MTA GTFS static, weekday 10:00-15:00 median hop times'}
json.dump(out,open('graph.json','w'),separators=(',',':'))
print(len(nodes),'stations',len(edges),'edges')
import os; print(os.path.getsize('graph.json'))
