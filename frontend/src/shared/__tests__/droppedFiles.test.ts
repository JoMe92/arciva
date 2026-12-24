import { expect, test, vi } from 'vitest'
import { droppedFiles, folderOf } from '../droppedFiles'

const fileEntry = (path: string, broken = false) => ({
  isFile: true,
  fullPath: path,
  file: (resolve: (file: File) => void, reject: (error: Error) => void) =>
    broken ? reject(new Error('no access')) : resolve(new File([], path.split('/').pop()!)),
})
const folderEntry = (path: string, children: object[]) => ({
  isDirectory: true,
  fullPath: path,
  createReader: () => {
    const portions = [children, []]
    return { readEntries: (resolve: (entries: object[]) => void) => resolve(portions.shift()!) }
  },
})

test('reads all folders and goes on after a file that cannot be read', async () => {
  const year = folderEntry('/2026', [
    folderEntry('/2026/05', [fileEntry('/2026/05/a.jpg'), fileEntry('/2026/05/b.jpg', true)]),
    folderEntry('/2026/06', [fileEntry('/2026/06/c.jpg')]),
  ])
  const unreadable = vi.fn()
  const data = { files: [], items: [{ webkitGetAsEntry: () => year }] }
  const files = await droppedFiles(data as unknown as DataTransfer, unreadable)
  expect(files.map((file) => [folderOf(file), file.name])).toEqual([
    ['2026/05', 'a.jpg'],
    ['2026/06', 'c.jpg'],
  ])
  expect(unreadable).toHaveBeenCalledExactlyOnceWith('/2026/05/b.jpg')
})
