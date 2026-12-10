import type { BoardObject } from '@/canvas/schema';

const MAX_HISTORY_ENTRIES = 80;

export class BoardHistory {
  private past: BoardObject[][] = [];
  private future: BoardObject[][] = [];
  private savedSnapshotJson: string;

  constructor(initialObjects: BoardObject[] = []) {
    this.savedSnapshotJson = JSON.stringify(initialObjects);
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  commit(previousObjects: BoardObject[]): void {
    this.past.push(previousObjects);
    if (this.past.length > MAX_HISTORY_ENTRIES) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(currentObjects: BoardObject[]): BoardObject[] | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(currentObjects);
    if (this.future.length > MAX_HISTORY_ENTRIES) {
      this.future.shift();
    }
    return prev;
  }

  redo(currentObjects: BoardObject[]): BoardObject[] | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(currentObjects);
    if (this.past.length > MAX_HISTORY_ENTRIES) {
      this.past.shift();
    }
    return next;
  }

  markSaved(objects: BoardObject[]): void {
    this.savedSnapshotJson = JSON.stringify(objects);
  }

  isDirty(currentObjects: BoardObject[]): boolean {
    return JSON.stringify(currentObjects) !== this.savedSnapshotJson;
  }

  reset(objects: BoardObject[]): void {
    this.past = [];
    this.future = [];
    this.savedSnapshotJson = JSON.stringify(objects);
  }
}
