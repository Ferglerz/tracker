import Foundation
import SwiftUI
import WidgetKit

/// Matches JS habit history keys, which use the device's local calendar day.
func getCurrentDateString() -> String {
    IonicStorageManager.appHistoryDateKey(for: Date())
}

/// Resolves which habits to render for a widget family:
/// 1. User's explicit picks from iOS "Edit Widget" (`SelectHabitsIntent.habits`)
/// 2. Legacy in-app widget assignments (`lock1` / `small1` / `medium1`) if present
/// 3. Top habits ordered by `listOrder` so newly placed widgets work immediately
func resolveHabitsForWidget(
    allHabits: [Habit],
    selectedIds: [String],
    family: WidgetFamily
) -> [Habit] {
    let capacity = family.habitCapacity
    guard capacity > 0, !allHabits.isEmpty else { return [] }

    let byId = Dictionary(uniqueKeysWithValues: allHabits.map { ($0.id, $0) })

    // 1. Native Edit Widget selections
    let explicitlySelected = selectedIds.compactMap { byId[$0] }
    if !explicitlySelected.isEmpty {
        return Array(explicitlySelected.prefix(capacity))
    }

    // 2. Fallback to legacy in-app slot assignments
    let fallbackKey = family.legacyFallbackAssignmentKey
    let legacyAssigned = allHabits
        .compactMap { habit -> (order: Int, habit: Habit)? in
            guard let assignment = habit.widgets?.assignments.first(where: { $0.type == fallbackKey }) else {
                return nil
            }
            return (assignment.order, habit)
        }
        .sorted { $0.order < $1.order }
        .map(\.habit)

    if !legacyAssigned.isEmpty {
        return Array(legacyAssigned.prefix(capacity))
    }

    // 3. Sensible default: top habits in list order
    return Array(allHabits.prefix(capacity))
}

// MARK: - Color Extension
extension Color {
    init?(hex: String) {
        var hexSanitized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        hexSanitized = hexSanitized.replacingOccurrences(of: "#", with: "")
        guard hexSanitized.count == 6 else { return nil }

        var rgb: UInt64 = 0
        guard Scanner(string: hexSanitized).scanHexInt64(&rgb) else { return nil }

        self.init(
            red: Double((rgb & 0xFF0000) >> 16) / 255.0,
            green: Double((rgb & 0x00FF00) >> 8) / 255.0,
            blue: Double(rgb & 0x0000FF) / 255.0
        )
    }
}
