package dev.runbook.orders;

import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private static final Logger log = LoggerFactory.getLogger(OrderController.class);

    private final OrderRepository orders;

    public OrderController(OrderRepository orders) {
        this.orders = orders;
    }

    @PostMapping
    ResponseEntity<Order> create(@Valid @RequestBody NewOrder request) {
        Order saved = orders.save(request);
        log.info("order created id={} item={} quantity={}", saved.id(), saved.item(), saved.quantity());
        return ResponseEntity.created(URI.create("/api/orders/" + saved.id())).body(saved);
    }

    @GetMapping
    List<Order> latest() {
        return orders.findLatest(50);
    }

    @GetMapping("/{id}")
    ResponseEntity<Order> byId(@PathVariable long id) {
        return ResponseEntity.of(orders.findById(id));
    }
}
