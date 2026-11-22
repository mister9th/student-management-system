import request from './request'

export interface UploadResult {
  /** Blob 对象 key，如 uploads/1699999999999_foo.png */
  key: string
  /** 文件访问 URL，可直接写入业务接口的 fileUrl / avatar 字段 */
  fileUrl: string
  /** 预签名直传 URL（一般无需关心） */
  uploadUrl: string
}

export interface UploadOptions {
  /** 业务类型：other（普通文件）/ avatar（头像，服务端覆盖写） */
  businessType?: string
  /** 上传进度回调，取值 0-100 */
  onProgress?: (percent: number) => void
}

const guessContentType = (file: File): string => file.type || 'application/octet-stream'

/**
 * 原生 PUT 直传到预签名 URL，绕过云函数 6MB 请求体限制。
 * 有进度回调时用 XMLHttpRequest，否则用 fetch。
 */
const putToPresignedUrl = (
  url: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<void> => {
  if (!onProgress) {
    return fetch(url, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': contentType },
    }).then((res) => {
      if (!res.ok) throw new Error(`文件直传失败（HTTP ${res.status}）`)
    })
  }

  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url, true)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onerror = () => reject(new Error('文件直传失败（网络错误）'))
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error(`文件直传失败（HTTP ${xhr.status}）`))
    }
    xhr.send(file)
  })
}

/**
 * 两步预签名上传：
 * 1) POST /file/get-upload-url 获取 { url, key }；
 * 2) 浏览器 PUT 直传文件字节；
 * 3) POST /file/confirm 写元数据并获取可访问的 fileUrl。
 */
export const uploadFile = async (file: File, options: UploadOptions = {}): Promise<UploadResult> => {
  const { businessType = 'other', onProgress } = options
  const contentType = guessContentType(file)

  // 1. 拿预签名上传地址
  const presign: any = await request.post('/file/get-upload-url', {
    fileName: file.name,
    contentType,
    businessType,
  })
  const uploadUrl: string | undefined = presign?.url || presign?.uploadUrl
  const key: string | undefined = presign?.key || presign?.fileKey
  // 预签名时使用的 Content-Type 必须原样带回，否则 Blob 校验不一致会返回 403
  const signedContentType: string = presign?.contentType || contentType
  if (!uploadUrl || !key) throw new Error('获取上传地址失败')

  // 2. 直传文件字节（不经过云函数 body）
  await putToPresignedUrl(uploadUrl, file, signedContentType, onProgress)

  // 3. 写元数据，优先用服务端返回的访问 URL
  let fileUrl = `/api/file/public/${encodeURIComponent(key)}`
  try {
    const confirmed: any = await request.post('/file/confirm', {
      key,
      fileName: file.name,
      fileSize: file.size,
      contentType: signedContentType,
      businessType,
    })
    if (confirmed?.fileUrl) fileUrl = confirmed.fileUrl
    else if (confirmed?.url) fileUrl = confirmed.url
  } catch {
    // confirm 尚未实现时退回用 key 作为资源标识
    fileUrl = key
  }

  return { key, fileUrl, uploadUrl }
}

export default uploadFile
