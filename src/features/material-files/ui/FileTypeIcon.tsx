import type { IconType } from 'react-icons';
import {
  FaFile,
  FaFileAudio,
  FaFileCode,
  FaFileExcel,
  FaFileImage,
  FaFileLines,
  FaFilePdf,
  FaFilePowerpoint,
  FaFileVideo,
  FaFileWord,
  FaFileZipper,
} from 'react-icons/fa6';

import type { MaterialFile } from '@/entities/plan';
import { cn } from '@/shared/lib';
import { getFileKind, type FileKind } from '../model/fileKind';

const VISUALS: Record<FileKind, { icon: IconType; className: string }> = {
  pdf: { icon: FaFilePdf, className: 'text-red-400' },
  image: { icon: FaFileImage, className: 'text-emerald-400' },
  word: { icon: FaFileWord, className: 'text-blue-400' },
  spreadsheet: { icon: FaFileExcel, className: 'text-green-400' },
  presentation: { icon: FaFilePowerpoint, className: 'text-orange-400' },
  text: { icon: FaFileLines, className: 'text-slate-300' },
  archive: { icon: FaFileZipper, className: 'text-amber-400' },
  audio: { icon: FaFileAudio, className: 'text-violet-400' },
  video: { icon: FaFileVideo, className: 'text-rose-400' },
  code: { icon: FaFileCode, className: 'text-cyan-400' },
  unknown: { icon: FaFile, className: 'text-gray-400' },
};

interface FileTypeIconProps {
  file: Pick<MaterialFile, 'name' | 'type'>;
  className?: string;
  size?: number;
}

export function FileTypeIcon({ file, className, size = 16 }: FileTypeIconProps) {
  const visual = VISUALS[getFileKind(file)];
  const Icon = visual.icon;
  return (
    <Icon aria-hidden="true" size={size} className={cn('shrink-0', visual.className, className)} />
  );
}
