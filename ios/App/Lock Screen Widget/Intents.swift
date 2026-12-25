import Foundation
import AppIntents
import WidgetKit

// MARK: - Configurable Widget AppEntity & Query (iOS 17+)

struct HabitAppEntity: AppEntity, Identifiable, Hashable {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Habit"
    static var defaultQuery = HabitEntityQuery()

    let id: String
    let name: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)")
    }
}

struct HabitEntityQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [HabitAppEntity] {
        let habits = (try? IonicStorageManager.shared.loadHabits()) ?? []
        let byId = Dictionary(uniqueKeysWithValues: habits.map { ($0.id, $0) })
        return identifiers.compactMap { id in
            guard let habit = byId[id] else { return nil }
            return HabitAppEntity(id: habit.id, name: habit.name)
        }
    }

    func entities(matching string: String) async throws -> [HabitAppEntity] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let habits = (try? IonicStorageManager.shared.loadHabits()) ?? []
        return habits
            .filter { query.isEmpty || $0.name.lowercased().contains(query) }
            .map { HabitAppEntity(id: $0.id, name: $0.name) }
    }

    func suggestedEntities() async throws -> [HabitAppEntity] {
        let habits = (try? IonicStorageManager.shared.loadHabits()) ?? []
        return habits.map { HabitAppEntity(id: $0.id, name: $0.name) }
    }

    func defaultResult() async -> HabitAppEntity? {
        nil
    }
}

struct SelectHabitsIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Select Habits"
    static var description = IntentDescription("Choose which habits to display in this widget.")

    @Parameter(title: "Habits")
    var habits: [HabitAppEntity]?

    init() {}

    init(habits: [HabitAppEntity]?) {
        self.habits = habits
    }
}

// MARK: - Interactive Widget Action Intents

struct ToggleHabitIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Habit"

    @Parameter(title: "Habit ID")
    var habitId: String

    init() {}

    init(habitId: String) {
        self.habitId = habitId
    }

    func perform() async throws -> some IntentResult {
        let habits = try IonicStorageManager.shared.loadHabits()
        if let habit = habits.first(where: { $0.id == habitId }) {
            let todayString = getCurrentDateString()
            let currentQuantity = habit.history[todayString]?.quantity ?? 0
            let newQuantity: Double = currentQuantity > 0 ? 0 : 1
            try IonicStorageManager.shared.updateHabitValue(
                habitId: habitId,
                value: newQuantity,
                date: todayString
            )
        }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct UpdateQuantityIntent: AppIntent {
    static var title: LocalizedStringResource = "Update Quantity"

    @Parameter(title: "Habit ID")
    var habitId: String

    @Parameter(title: "Increment")
    var increment: Bool

    init() {}

    init(habitId: String, increment: Bool = true) {
        self.habitId = habitId
        self.increment = increment
    }

    func perform() async throws -> some IntentResult {
        let habits = try IonicStorageManager.shared.loadHabits()
        if let habit = habits.first(where: { $0.id == habitId }) {
            let todayString = getCurrentDateString()
            let currentQuantity = habit.history[todayString]?.quantity ?? 0
            let newValue: Double = increment ? currentQuantity + 1 : max(0, currentQuantity - 1)
            try IonicStorageManager.shared.updateHabitValue(
                habitId: habitId,
                value: newValue,
                date: todayString
            )
        }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
