import Foundation
import WidgetKit

extension WidgetFamily {
    var habitCapacity: Int {
        switch self {
        case .accessoryRectangular: return 2
        case .systemSmall: return 4
        case .systemMedium: return 8
        case .systemLarge: return 12
        default: return 4
        }
    }

    var habitColumns: Int {
        switch self {
        case .accessoryRectangular, .systemSmall: return 1
        case .systemMedium, .systemLarge: return 2
        default: return 1
        }
    }

    var habitRows: Int {
        switch self {
        case .accessoryRectangular: return 2
        case .systemSmall, .systemMedium: return 4
        case .systemLarge: return 6
        default: return 4
        }
    }

    /// Legacy in-app widget assignment key used as fallback when no habits were picked via Edit Widget.
    var legacyFallbackAssignmentKey: String {
        switch self {
        case .accessoryRectangular: return "lock1"
        case .systemSmall: return "small1"
        case .systemMedium, .systemLarge: return "medium1"
        default: return "small1"
        }
    }
}
