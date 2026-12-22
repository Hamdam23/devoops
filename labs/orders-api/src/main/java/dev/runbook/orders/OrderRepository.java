package dev.runbook.orders;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class OrderRepository {

    private final JdbcClient jdbc;

    public OrderRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Order save(NewOrder order) {
        return jdbc.sql("""
                        insert into orders (customer, item, quantity)
                        values (:customer, :item, :quantity)
                        returning id, customer, item, quantity, created_at
                        """)
                .param("customer", order.customer())
                .param("item", order.item())
                .param("quantity", order.quantity())
                .query(OrderRepository::map)
                .single();
    }

    public Optional<Order> findById(long id) {
        return jdbc.sql("select id, customer, item, quantity, created_at from orders where id = :id")
                .param("id", id)
                .query(OrderRepository::map)
                .optional();
    }

    public List<Order> findLatest(int limit) {
        return jdbc.sql("select id, customer, item, quantity, created_at from orders order by id desc limit :limit")
                .param("limit", limit)
                .query(OrderRepository::map)
                .list();
    }

    private static Order map(ResultSet rs, int row) throws SQLException {
        return new Order(
                rs.getLong("id"),
                rs.getString("customer"),
                rs.getString("item"),
                rs.getInt("quantity"),
                rs.getTimestamp("created_at").toInstant());
    }
}
