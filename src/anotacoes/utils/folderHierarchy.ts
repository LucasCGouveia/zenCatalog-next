export type FolderLink = { id: string; parentId: string | null };
export const MAX_FOLDER_DEPTH = 8;

export function folderPath(folders: FolderLink[], id: string): string[] {
  const byId = new Map(folders.map(f => [f.id, f]));
  const path: string[] = [];
  const visited = new Set<string>();
  let current: string | null = id;
  while (current !== null) {
    if (visited.has(current)) throw new Error("Hierarquia circular de pastas.");
    visited.add(current);
    const folder = byId.get(current);
    if (!folder) throw new Error("Pasta inválida.");
    path.unshift(folder.id);
    current = folder.parentId;
  }
  return path;
}

export function assertFolderDestination(folders: FolderLink[], id: string | null, parentId: string | null) {
  const parentPath = parentId === null ? [] : folderPath(folders, parentId);
  if (id !== null && parentPath.includes(id)) throw new Error("Não é possível mover uma pasta para dentro dela mesma ou de uma subpasta.");
  let height = 1;
  if (id !== null) {
    folderPath(folders,id);
    for (const folder of folders) {
      const path = folderPath(folders, folder.id);
      const at = path.indexOf(id);
      if (at >= 0) height = Math.max(height, path.length - at);
    }
  }
  if (parentPath.length + height > MAX_FOLDER_DEPTH) throw new Error("Limite de 8 níveis de pastas.");
}

export function visibleFolders<T extends FolderLink>(folders:T[], expanded:ReadonlySet<string>) {
  const children = new Map<string | null, T[]>();
  for(const folder of folders) {
    const siblings=children.get(folder.parentId)??[];
    siblings.push(folder);children.set(folder.parentId,siblings);
  }
  const result:{folder:T;depth:number}[]=[];
  const seen=new Set<string>();
  function walk(parentId:string|null,depth:number) {
    for(const folder of children.get(parentId)??[]) {
      if(seen.has(folder.id)) continue;
      seen.add(folder.id);result.push({folder,depth});
      if(expanded.has(folder.id))walk(folder.id,depth+1);
    }
  }
  walk(null,0);return result;
}
