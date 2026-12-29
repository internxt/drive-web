export interface ReplacedFile {
  uuid: string;
  bucket: string;
}

export interface FileToUpload {
  name: string;
  size: number;
  type: string;
  content: File;
  parentFolderId: string;
  replacedFile?: ReplacedFile;
}
