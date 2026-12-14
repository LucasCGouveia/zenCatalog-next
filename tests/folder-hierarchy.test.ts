import test from "node:test";
import assert from "node:assert/strict";
import { folderPath, visibleFolders, assertFolderDestination } from "../src/anotacoes/utils/folderHierarchy";
const folders=[{id:"root",parentId:null},{id:"other",parentId:null},{id:"child",parentId:"root"},{id:"grand",parentId:"child"}];
test("existing root folders stay roots; expand nested folders independently",()=>{
  assert.deepEqual(visibleFolders(folders,new Set()).map(x=>x.folder.id),["root","other"]);
  assert.deepEqual(visibleFolders(folders,new Set(["root","child"])).map(x=>[x.folder.id,x.depth]),[["root",0],["child",1],["grand",2],["other",0]]);
  assert.deepEqual(folderPath(folders,"grand"),["root","child","grand"]);
});
test("moving a folder allows root or another tree, rejects self and descendants",()=>{
  assert.doesNotThrow(()=>assertFolderDestination(folders,"child","other"));
  assert.doesNotThrow(()=>assertFolderDestination(folders,"child",null));
  assert.throws(()=>assertFolderDestination(folders,"root","grand"));
  assert.throws(()=>assertFolderDestination(folders,"root","root"));
  assert.throws(()=>assertFolderDestination(folders,null,"foreign"));
});
test("depth cap includes descendants",()=>{
  const chain=Array.from({length:8},(_,i)=>({id:"p"+i,parentId:i?"p"+(i-1):null}));
  assert.throws(()=>assertFolderDestination(chain,null,"p7"));
  assert.doesNotThrow(()=>assertFolderDestination(chain,null,"p6"));
  assert.throws(()=>assertFolderDestination([...chain,...folders],"root","p6"));
});
