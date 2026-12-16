// Формула: для перехода на следующий уровень нужно всё больше XP
// LVL 1: 0 XP, LVL 2: 100 XP, LVL 3: 300 XP, LVL 4: 600 XP...
export function getLevelInfo(xp = 0) {
  let level = 1
  let xpForNext = 100
  let totalXpForCurrent = 0
  
  while (xp >= totalXpForCurrent + xpForNext) {
    totalXpForCurrent += xpForNext
    level++
    xpForNext = Math.floor(xpForNext * 1.5) // Каждый уровень требует на 50% больше XP
  }

  const currentXpInLevel = xp - totalXpForCurrent
  const progress = (currentXpInLevel / xpForNext) * 100

  return {
    level,
    xp,
    currentXpInLevel,
    xpForNext,
    progress: Math.min(progress, 100),
    nextLevelXp: totalXpForCurrent + xpForNext
  }
}

// Награды по уровням
export const LEVEL_REWARDS = [
  { level: 5, title: 'Рамка аватара', icon: 'shield-outline' },
  { level: 10, title: 'Особый значок', icon: 'ribbon-outline' },
  { level: 20, title: 'Золотое оформление', icon: 'star-outline' },
  { level: 30, title: 'Эффект ника', icon: 'flash-outline' },
  { level: 50, title: 'Эксклюзивная тема', icon: 'color-palette-outline' },
  { level: 100, title: 'Статус HYPE GOD', icon: 'skull-outline' },
]