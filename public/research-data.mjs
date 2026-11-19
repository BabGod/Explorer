export function mergeResearch(base,extra){
 if(!extra)return base;
 const merged=structuredClone(base),combine=(a,b)=>[...new Map([...a,...b].map(x=>[x.id,x])).values()];
 merged.sources=combine(base.sources,extra.sources||[]);
 merged.records=combine(base.records,extra.records||[]);
 merged.areas=combine(base.areas,extra.areas||[]).map(a=>({...a,...extra.areaUpdates?.find(x=>x.id===a.id)}));
 merged.minerals=combine(base.minerals,extra.minerals||[]);
 merged.coverage=extra.coverage;merged.inventory=extra.inventory;merged.expansionImport=extra.import;
 return merged;
}
