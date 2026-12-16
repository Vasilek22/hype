import { Modal, View, Text, TouchableOpacity, StyleSheet, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const NEON = '#a3e635'

export default function ConfirmModal({
  visible,
  title = 'Удалить?',
  message = 'Это действие нельзя отменить.',
  confirmText = 'Удалить',
  cancelText = 'Отмена',
  onCancel,
  onConfirm,
  isDestructive = true,
  iconName, // 👈 новый проп
}) {
  const icon = iconName || (isDestructive ? 'trash-outline' : 'help-circle-outline')

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={s.backdrop} onPress={onCancel}>
        <Pressable style={s.alertBox} onPress={(e) => e.stopPropagation()}>

          {/* Иконка */}
          <View style={[s.iconWrap, isDestructive && s.iconWrapDanger]}>
            <Ionicons
              name={icon}
              size={32}
              color={isDestructive ? '#ef4444' : NEON}
            />
          </View>

          {/* Текст */}
          <Text style={s.title}>{title}</Text>
          <Text style={s.message}>{message}</Text>

          {/* Кнопки */}
          <View style={s.btnRow}>
            <TouchableOpacity style={s.cancelBtn} onPress={onCancel} activeOpacity={0.7}>
              <Text style={s.cancelText}>{cancelText}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.confirmBtn, isDestructive ? s.btnDanger : s.btnNeon]}
              onPress={onConfirm}
              activeOpacity={0.8}
            >
              <Text style={[s.confirmText, !isDestructive && { color: '#000' }]}>
                {confirmText}
              </Text>
            </TouchableOpacity>
          </View>

        </Pressable>
      </Pressable>
    </Modal>
  )
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  alertBox: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#09090b',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272a',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(163, 230, 53, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconWrapDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    color: '#a1a1aa',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#18181b',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272a',
  },
  cancelText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  btnDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  btnNeon: {
    backgroundColor: NEON,
  },
  confirmText: {
    color: '#ef4444',
    fontWeight: 'bold',
    fontSize: 15,
  },
})