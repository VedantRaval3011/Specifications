import { NextResponse } from 'next/server';
import { listDocxFiles } from '@/lib/docxParser';
import path from 'path';

const FILES_DIRECTORY = process.env.FILES_DIRECTORY || './files';

export async function GET() {
  try {
    const filesDir = path.resolve(process.cwd(), FILES_DIRECTORY);
    const files = listDocxFiles(filesDir);

    return NextResponse.json({
      success: true,
      directory: filesDir,
      count: files.length,
      files: files.map(file => ({
        name: file,
        path: path.join(filesDir, file)
      }))
    });
  } catch (error) {
    console.error('Error listing files:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to list files' },
      { status: 500 }
    );
  }
}
