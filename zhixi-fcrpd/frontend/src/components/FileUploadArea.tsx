import React, { useId, useMemo, useRef, useState } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Upload, FileText, X } from 'lucide-react';

export type FileUploadStatus = 'pending' | 'uploading' | 'uploaded' | 'error';

export interface FileUploadItem {
  id?: string;
  name: string;
  size?: number;
  status?: FileUploadStatus;
  statusLabel?: string;
  error?: string;
}

interface FileUploadAreaProps {
  title?: string;
  description?: string;
  acceptedFormats: string;
  maxSize: string;
  onFileUpload?: (files: File[]) => void;
  className?: string;
  files?: FileUploadItem[];
  onRemoveFile?: (file: FileUploadItem, index: number) => void;
  inputId?: string;
}

export function FileUploadArea({ 
  title,
  description, 
  acceptedFormats, 
  maxSize, 
  onFileUpload,
  className = "",
  files: controlledFiles,
  onRemoveFile,
  inputId,
}: FileUploadAreaProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const generatedId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const acceptAttribute = useMemo(() => {
    return acceptedFormats
      .split(',')
      .map((format) => format.trim())
      .filter(Boolean)
      .map((format) => (format.startsWith('.') ? format.toLowerCase() : `.${format.toLowerCase()}`))
      .join(',');
  }, [acceptedFormats]);

  const displayFiles: FileUploadItem[] = useMemo(() => {
    if (controlledFiles) return controlledFiles;
    return uploadedFiles.map((file, index) => ({
      id: `${file.name}-${file.size ?? 0}-${file.lastModified ?? index}`,
      name: file.name,
      size: file.size,
      status: 'uploaded',
    }));
  }, [controlledFiles, uploadedFiles]);

  const isCompact = className.includes('compact');
  const isCompactSmall = className.includes('compact-small');

  const formatSize = (size?: number) => {
    if (typeof size !== 'number' || Number.isNaN(size)) {
      return '';
    }
    if (size === 0) return '0 B';
    const mb = size / 1024 / 1024;
    if (mb >= 0.1) {
      return `${mb.toFixed(2)} MB`;
    }
    const kb = size / 1024;
    if (kb >= 0.1) {
      return `${kb.toFixed(0)} KB`;
    }
    return `${size} B`;
  };

  const getStatusBadgeClass = (status?: FileUploadStatus) => {
    switch (status) {
      case 'uploading':
        return 'text-amber-600';
      case 'uploaded':
        return 'text-emerald-600';
      case 'error':
        return 'text-red-600';
      default:
        return 'text-blue-600';
    }
  };

  const getStatusLabel = (item: FileUploadItem) => {
    if (item.statusLabel) return item.statusLabel;
    switch (item.status) {
      case 'uploading':
        return '上传中';
      case 'uploaded':
        return '已上传';
      case 'error':
        return '失败';
      case 'pending':
        return '待上传';
      default:
        return '';
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    const droppedFiles = Array.from(e.dataTransfer.files);
    if (droppedFiles.length === 0) return;
    if (!controlledFiles) {
      setUploadedFiles((prev) => [...prev, ...droppedFiles]);
    }
    onFileUpload?.(droppedFiles);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files);
      if (!controlledFiles) {
        setUploadedFiles((prev) => [...prev, ...selectedFiles]);
      }
      onFileUpload?.(selectedFiles);
      e.target.value = '';
    }
  };

  const removeFile = (index: number) => {
    const target = displayFiles[index];
    if (!target) return;
    if (controlledFiles) {
      onRemoveFile?.(target, index);
      return;
    }
    setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className={className}>
      {title && (
        <div className={isCompactSmall ? "mb-3" : isCompact ? "mb-4" : "mb-6"}>
          <h3 className="font-medium text-gray-900 mb-2 text-lg">{title}</h3>
          {description && (
            <p className="text-base text-gray-600">{description}</p>
          )}
        </div>
      )}
      
      <Card 
        className={`${isCompactSmall ? 'p-6' : isCompact ? 'p-8' : 'p-12'} border-2 border-dashed transition-colors cursor-pointer ${
          isDragOver 
            ? 'border-blue-400 bg-blue-50' 
            : 'border-gray-300 bg-gray-50'
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="text-center">
          <Upload className={`${isCompactSmall ? 'w-8 h-8' : isCompact ? 'w-10 h-10' : 'w-12 h-12'} text-gray-400 mx-auto ${isCompactSmall ? 'mb-3' : isCompact ? 'mb-4' : 'mb-6'}`} />
          <div className={isCompactSmall ? "mb-3" : isCompact ? "mb-4" : "mb-6"}>
            <p className={`${isCompactSmall ? 'text-sm' : isCompact ? 'text-base' : 'text-lg'} font-medium text-gray-700 mb-2`}>
              Drag and drop file here
            </p>
            <p className={`${isCompactSmall ? 'text-xs' : isCompact ? 'text-sm' : 'text-base'} text-gray-500`}>
              Limit {maxSize} per file • {acceptedFormats}
            </p>
          </div>
          
          <input
            type="file"
            id={inputId ?? generatedId}
            className="hidden"
            ref={fileInputRef}
            accept={acceptAttribute}
            multiple
            onChange={handleFileSelect}
          />
          <Button 
            variant="outline" 
            onClick={() => fileInputRef.current?.click()}
            className={`border-gray-300 ${isCompactSmall ? 'px-3 py-1.5 text-sm' : isCompact ? 'px-4 py-2' : 'px-6 py-2'}`}
          >
            Browse files
          </Button>
        </div>
      </Card>

      {/* Uploaded Files */}
      {displayFiles.length > 0 && (
        <div className={`${isCompactSmall ? 'mt-3' : isCompact ? 'mt-4' : 'mt-6'} space-y-3`}>
          {displayFiles.map((file, index) => (
            <div 
              key={file.id ?? `${file.name}-${index}`}
              className={`flex items-center gap-4 ${isCompactSmall ? 'p-2.5' : isCompact ? 'p-3' : 'p-4'} bg-blue-50 rounded-lg border border-blue-200`}
            >
              <FileText className={`${isCompactSmall ? 'w-4 h-4' : 'w-5 h-5'} text-blue-600`} />
              <div className="flex-1 min-w-0">
                <p className={`${isCompactSmall ? 'text-xs' : isCompact ? 'text-sm' : 'text-base'} font-medium text-blue-900 truncate`}>
                  {file.name}
                </p>
                <div className={`flex items-center gap-3 ${isCompactSmall ? 'text-[10px]' : 'text-xs'} text-blue-600`}>
                  {typeof file.size === 'number' && (
                    <span>{formatSize(file.size)}</span>
                  )}
                  {getStatusLabel(file) && (
                    <span className={getStatusBadgeClass(file.status)}>{getStatusLabel(file)}</span>
                  )}
                </div>
                {file.error && (
                  <p className={`${isCompactSmall ? 'text-[10px]' : 'text-xs'} text-red-600 mt-1`}>
                    {file.error}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeFile(index)}
                className="text-blue-600 hover:text-blue-700 h-auto p-2"
              >
                <X className={`${isCompactSmall ? 'w-4 h-4' : 'w-5 h-5'}`} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
