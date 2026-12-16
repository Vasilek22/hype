// Замена Alert: системный Alert с кнопками не работает в браузере
import { useState, useEffect } from 'react'
import { Modal, Pressable, Text, StyleSheet } from 'react-native'

const hosts = []
export const Alert = {
  alert: (title, message, buttons) => hosts[hosts.length - 1]?.({ title, message, buttons }),
}

export function DialogHost() {
  const [d, setD] = useState(null)
  useEffect(() => {
    hosts.push(setD)
    return () => { hosts.splice(hosts.indexOf(setD), 1) }
  }, [])
  if (!d) return null
  const close = () => setD(null)
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <Pressable style={s.bg} onPress={close}>
        <Pressable style={s.card} onPress={() => {}}>
          <Text style={s.title}>{d.title}</Text>
          {!!d.message && <Text style={s.msg}>{d.message}</Text>}
          {(d.buttons || [{ text: 'Понятно' }]).map((b) => (
            <Pressable key={b.text} style={s.btn} onPress={() => { close(); b.onPress?.() }}>
              <Text style={[s.btnText, b.style === 'destructive' && { color: '#f87171' }]}>{b.text}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: '#18181b', borderRadius: 20, padding: 20, gap: 8 },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  msg: { color: '#a1a1aa', fontSize: 14 },
  btn: { backgroundColor: '#27272a', borderRadius: 12, padding: 14, alignItems: 'center' },
  btnText: { color: '#a3e635', fontWeight: '600', fontSize: 15 },
})