import SwiftUI
import WidgetKit

struct WidgetGridLayout: View {
    let habits: [Habit]
    let widgetFamily: WidgetFamily
    let timelineDate: Date

    private var columns: [GridItem] {
        Array(
            repeating: GridItem(.flexible(), spacing: 12),
            count: widgetFamily.habitColumns
        )
    }

    private var supportsPerRowLinks: Bool {
        widgetFamily == .systemMedium || widgetFamily == .systemLarge
    }

    var body: some View {
        LazyVGrid(columns: columns, spacing: 10) {
            ForEach(habits) { habit in
                HabitRow(
                    habit: habit,
                    widgetFamily: widgetFamily,
                    timelineDate: timelineDate,
                    enableRowLink: supportsPerRowLinks
                )
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(.horizontal, 12)
        .padding(.vertical, 12)
    }
}
