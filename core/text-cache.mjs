// Disposable text only; byte accounting deliberately assumes UTF-16 storage.
export class TextCache {
  constructor({maxBytes=8*1024*1024,maxEntries=32}={}){this.maxBytes=maxBytes;this.maxEntries=maxEntries;this.entries=new Map();this.bytes=0;}
  delete(id){const entry=this.entries.get(id);if(entry){this.bytes-=entry.bytes;this.entries.delete(id);}}
  get(id,source){const entry=this.entries.get(id);if(!entry)return undefined;if(entry.source!==source){this.delete(id);return undefined;}this.entries.delete(id);this.entries.set(id,entry);return entry.text;}
  set(id,source,text){this.delete(id);const bytes=text.length*2;if(bytes>this.maxBytes)return;this.entries.set(id,{source,text,bytes});this.bytes+=bytes;while(this.bytes>this.maxBytes||this.entries.size>this.maxEntries)this.delete(this.entries.keys().next().value);}
  stats(){return {entries:this.entries.size,bytes:this.bytes,maxBytes:this.maxBytes,maxEntries:this.maxEntries};}
}
