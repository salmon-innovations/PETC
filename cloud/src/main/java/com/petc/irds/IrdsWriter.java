package com.petc.irds;

import java.sql.*;
import java.util.*;
import java.util.stream.Collectors;
import javax.sql.DataSource;

/** An uncertain outcome must be reconciled before replay. */
public final class IrdsWriter {
    public enum Outcome { INSERTED, ALREADY_PRESENT }
    private static final List<String> KEY = List.of("itkey", "cec_number", "plate_no", "image_filename");
    private final DataSource source;
    private final boolean enabled;
    public IrdsWriter(DataSource source, boolean enabled) { this.source = source; this.enabled = enabled; }
    public Outcome insert(IrdsRecord record) throws SQLException {
        if (!enabled) throw new IllegalStateException("IRDS upload is disabled");
        Map<String, Object> row = record.values();
        if (row.get("itkey") == null) throw new IllegalArgumentException("IRDS itkey is required for safe duplicate detection");
        try (Connection conn = source.getConnection()) {
            Outcome found = find(conn, row);
            if (found != null) return found;
            String columns = row.keySet().stream().map(c -> "`" + c + "`").collect(Collectors.joining(","));
            String placeholders = row.keySet().stream().map(c -> "?").collect(Collectors.joining(","));
            try (PreparedStatement ps = conn.prepareStatement("INSERT INTO `lto_petcdb`.`digiflash` (" + columns + ") VALUES (" + placeholders + ")")) {
                int i = 1;
                for (Object value : row.values()) ps.setObject(i++, value);
                if (ps.executeUpdate() != 1) throw new SQLException("IRDS insert did not affect exactly one row");
                return Outcome.INSERTED;
            } catch (SQLException e) {
                if (e.getErrorCode() != 1062) throw e;
                Outcome duplicate = find(conn, row);
                if (duplicate != null) return duplicate;
                throw new SQLException("IRDS duplicate requires manual reconciliation", e);
            }
        }
    }
    private Outcome find(Connection conn, Map<String, Object> row) throws SQLException {
        String matches = row.keySet().stream().map(c -> IrdsRecord.STRINGS.containsKey(c) ? "BINARY `" + c + "` <=> BINARY ?" : "`" + c + "` <=> ?").collect(Collectors.joining(" AND "));
        String where = KEY.stream().map(c -> "`" + c + "` = ?").collect(Collectors.joining(" AND "));
        try (PreparedStatement ps = conn.prepareStatement("SELECT (" + matches + ") FROM `lto_petcdb`.`digiflash` WHERE " + where + " LIMIT 2")) {
            int i = 1;
            for (Object value : row.values()) ps.setObject(i++, value);
            for (String key : KEY) ps.setObject(i++, row.get(key));
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) return null;
                boolean exact = rs.getBoolean(1);
                if (rs.next() || !exact) throw new SQLException("IRDS key collision requires manual reconciliation");
                return Outcome.ALREADY_PRESENT;
            }
        }
    }
}
