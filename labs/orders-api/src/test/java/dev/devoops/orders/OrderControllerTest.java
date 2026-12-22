package dev.devoops.orders;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** Web layer only: these tests need no database, so they run anywhere, also inside a pipeline. */
@WebMvcTest(OrderController.class)
class OrderControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    OrderRepository orders;

    @Test
    void createsAnOrder() throws Exception {
        given(orders.save(any())).willReturn(new Order(7, "amina", "keyboard", 2, Instant.EPOCH));

        mvc.perform(post("/api/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"customer":"amina","item":"keyboard","quantity":2}
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/orders/7"))
                .andExpect(jsonPath("$.item").value("keyboard"));
    }

    @Test
    void rejectsAnOrderWithoutQuantity() throws Exception {
        mvc.perform(post("/api/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"customer":"amina","item":"keyboard"}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void returns404ForAnUnknownOrder() throws Exception {
        given(orders.findById(99)).willReturn(Optional.empty());

        mvc.perform(get("/api/orders/99")).andExpect(status().isNotFound());
    }
}
