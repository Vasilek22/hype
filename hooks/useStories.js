import { useState, useCallback, useEffect, useRef } from 'react'
import * as VideoThumbnails from 'expo-video-thumbnails'
import { supabase } from '../lib/supabase'
import { uploadImage } from '../lib/uploadImage'
import { uploadVideo, removeFromStorage } from '../lib/uploadVideo'
import { isUuid } from '../lib/utils'
import { useAuth } from '../contexts/AuthContext'

const BUCKET = 'stories'
const COLS = 'id, user_id, title, video_url, cover_url, created_at'
export const TITLE_MAX = 20

async function makeCover(videoUri, userId) {
  for (const time of [500, 0]) {
    try {
      const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, { time, quality: 0.6 })
      return await uploadImage(BUCKET, uri, userId)
    } catch {}
  }
  return null
}

function validateTitle(title) {
  const clean = (title || '').trim()
  if (!clean || clean.length > TITLE_MAX) {
    throw new Error(`Название: от 1 до ${TITLE_MAX} символов.`)
  }
  return clean
}

export function useStories(userId) {
  const { user } = useAuth()
  const myId = user?.id
  
  const [stories, setStories] = useState([])
  const [viewedStoryIds, setViewedStoryIds] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const reqId = useRef(0)

  const load = useCallback(async () => {
    if (!isUuid(userId)) {
      setStories([])
      setLoading(false)
      return
    }
    const id = ++reqId.current
    
    // 1. Загружаем сами истории профиля
    const { data, error } = await supabase
      .from('stories')
      .select(COLS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      
    if (id !== reqId.current) return
    if (!error) setStories(data || [])

    // 2. Загружаем просмотры текущего пользователя (чтобы знать, что он видел)
    if (myId) {
      const { data: views } = await supabase
        .from('story_views')
        .select('story_id')
        .eq('viewer_id', myId)
      
      if (views) setViewedStoryIds(new Set(views.map(v => v.story_id)))
    }
    
    setLoading(false)
  }, [userId, myId])

  useEffect(() => {
    setLoading(true)
    load()
  }, [load])

  const markAsViewed = useCallback(async (storyId) => {
    if (!myId || viewedStoryIds.has(storyId)) return
    
    // Оптимистично обновляем UI
    setViewedStoryIds(prev => new Set([...prev, storyId]))
    
    try {
      await supabase.from('story_views').insert({
        story_id: storyId,
        viewer_id: myId
      })
    } catch (e) {
      console.error('Не удалось сохранить просмотр', e)
    }
  }, [myId, viewedStoryIds])

  const addStory = useCallback(async ({ title, videoUri }) => {
    const clean = validateTitle(title)
    if (!videoUri) throw new Error('Выберите видео.')

    setBusy(true)
    let videoUrl = null
    let coverUrl = null
    try {
      videoUrl = await uploadVideo(BUCKET, videoUri, userId)
      coverUrl = await makeCover(videoUri, userId)
      const { data, error } = await supabase
        .from('stories')
        .insert({ user_id: userId, title: clean, video_url: videoUrl, cover_url: coverUrl })
        .select(COLS)
        .single()
      if (error) throw error
      setStories((prev) => [data, ...prev])
      return data
    } catch (e) {
      await removeFromStorage(BUCKET, [videoUrl, coverUrl])
      throw e
    } finally {
      setBusy(false)
    }
  }, [userId])

  const updateStory = useCallback(async (story, { title, videoUri }) => {
    const clean = validateTitle(title)
    const fields = {}
    if (clean !== story.title) fields.title = clean

    setBusy(true)
    let newVideo = null
    let newCover = null
    try {
      if (videoUri) {
        newVideo = await uploadVideo(BUCKET, videoUri, userId)
        newCover = await makeCover(videoUri, userId)
        fields.video_url = newVideo
        fields.cover_url = newCover
      }
      if (!Object.keys(fields).length) return story

      const { data, error } = await supabase
        .from('stories')
        .update(fields)
        .eq('id', story.id)
        .eq('user_id', userId)
        .select(COLS)
        .single()
      if (error) throw error

      setStories((prev) => prev.map((s) => (s.id === story.id ? data : s)))
      if (videoUri) removeFromStorage(BUCKET, [story.video_url, story.cover_url])
      return data
    } catch (e) {
      if (videoUri) await removeFromStorage(BUCKET, [newVideo, newCover])
      throw e
    } finally {
      setBusy(false)
    }
  }, [userId])

  const removeStory = useCallback(async (story) => {
    const { data, error } = await supabase
      .from('stories')
      .delete()
      .eq('id', story.id)
      .eq('user_id', userId)
      .select('id')
    if (error) throw error
    if (!data?.length) throw new Error('Не удалось удалить историю.')
    setStories((prev) => prev.filter((s) => s.id !== story.id))
    removeFromStorage(BUCKET, [story.video_url, story.cover_url])
  }, [userId])

  return { stories, viewedStoryIds, markAsViewed, loading, busy, reload: load, addStory, updateStory, removeStory }
}