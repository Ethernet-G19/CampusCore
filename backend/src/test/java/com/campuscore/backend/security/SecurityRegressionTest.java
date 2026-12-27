package com.campuscore.backend.security;

import com.campuscore.backend.config.SecurityConfig;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@org.springframework.test.context.TestPropertySource(properties = {
    "application.security.jwt.expiration=900000",
    "application.security.jwt.secret-key=3cfa76ef14937c1c0ea519f8fc057a80fcd04a7420f8e8bcd0a7567c272e007b"
})
@SpringJUnitWebConfig(SecurityRegressionTest.Config.class)
class SecurityRegressionTest {
    @Configuration @EnableWebMvc
    @Import({SecurityConfig.class,JwtAuthenticationFilter.class,JwtService.class,Endpoints.class})
    static class Config {
        @Bean UserDetailsService users() { return mock(UserDetailsService.class); }
    }
    @RestController static class Endpoints {
        @RequestMapping({"/api/v1/faculties", "/api/v1/degrees", "/api/v1/batches",
                "/api/v1/notices",
                "/api/v1/admin/appoint-rep", "/api/v1/admin/appoint-faculty-admin",
                "/api/v1/admin/invite-student"})
        String academic() { return "ok"; }
    }
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy chain;
    @Autowired JwtService jwt;
    @Autowired UserDetailsService users;
    MockMvc mvc;
    User user;
    @BeforeEach void setup() {
        reset(users);
        ReflectionTestUtils.setField(jwt,"secretKey","3cfa76ef14937c1c0ea519f8fc057a80fcd04a7420f8e8bcd0a7567c272e007b");
        ReflectionTestUtils.setField(jwt,"jwtExpiration",900000L);
        mvc=MockMvcBuilders.webAppContextSetup(context).addFilters(chain).build();
        user=new User(); user.setEmail("student@campus.edu"); user.setRole(Role.STUDENT); user.setActivated(true);
        when(users.loadUserByUsername(user.getEmail())).thenAnswer(call -> user);
    }
    @ParameterizedTest @CsvSource({"POST,faculties","PUT,faculties","DELETE,faculties","POST,degrees","PUT,degrees","DELETE,degrees"})
    void facultyAndDegreeModificationsRequireSystemAdmin(String method,String resource) throws Exception {
        String bearer="Bearer "+jwt.generateToken(user);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/"+resource).header("Authorization",bearer)).andExpect(status().isForbidden());
        user.setRole(Role.FACULTY_ADMIN);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/"+resource).header("Authorization",bearer)).andExpect(status().isForbidden());
        user.setRole(Role.SYSTEM_ADMIN);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/"+resource).header("Authorization",bearer)).andExpect(status().isOk());
    }
    @ParameterizedTest @CsvSource({"POST","PUT","DELETE"})
    void facultyAdminCanManageBatchesAtUrlAuthorizationLayer(String method) throws Exception {
        String bearer="Bearer "+jwt.generateToken(user);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/batches").header("Authorization",bearer)).andExpect(status().isForbidden());
        user.setRole(Role.FACULTY_ADMIN);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/batches").header("Authorization",bearer)).andExpect(status().isOk());
        user.setRole(Role.SYSTEM_ADMIN);
        mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),"/api/v1/batches").header("Authorization",bearer)).andExpect(status().isOk());
    }
    @Test void appointmentRoutesAreRestrictedByRole() throws Exception {
        String bearer="Bearer "+jwt.generateToken(user);
        mvc.perform(post("/api/v1/admin/appoint-faculty-admin").header("Authorization",bearer)).andExpect(status().isForbidden());
        user.setRole(Role.FACULTY_ADMIN);
        mvc.perform(post("/api/v1/admin/appoint-faculty-admin").header("Authorization",bearer)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/appoint-rep").header("Authorization",bearer)).andExpect(status().isOk());
        user.setRole(Role.MAIN_REP);
        mvc.perform(post("/api/v1/admin/appoint-rep").header("Authorization",bearer)).andExpect(status().isOk());
        mvc.perform(post("/api/v1/admin/invite-student").header("Authorization",bearer)).andExpect(status().isOk());
        user.setRole(Role.STUDENT);
        mvc.perform(post("/api/v1/admin/appoint-rep").header("Authorization",bearer)).andExpect(status().isForbidden());
    }
    @Test void studentCanRead() throws Exception {
        mvc.perform(get("/api/v1/faculties").header("Authorization","Bearer "+jwt.generateToken(user))).andExpect(status().isOk());
    }
    @Test void noticesAreReadableByAllAuthenticatedRolesButPublishableOnlyByAdmins() throws Exception {
        String bearer = "Bearer " + jwt.generateToken(user);
        mvc.perform(get("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isOk());
        mvc.perform(post("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isForbidden());
        user.setRole(Role.MAIN_REP);
                // Reps now reach the service; NoticeService enforces per audience (see NoticeEndpointSecurityTest).
        mvc.perform(post("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isOk());
        user.setRole(Role.SUB_REP);
        mvc.perform(post("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isOk());
        user.setRole(Role.FACULTY_ADMIN);
        mvc.perform(post("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isOk());
        user.setRole(Role.SYSTEM_ADMIN);
        mvc.perform(post("/api/v1/notices").header("Authorization", bearer)).andExpect(status().isOk());
    }
    @Test void missingJwtIs401() throws Exception { mvc.perform(get("/api/v1/faculties")).andExpect(status().isUnauthorized()); }
    @Test void malformedJwtIs401() throws Exception { mvc.perform(get("/api/v1/faculties").header("Authorization","Bearer garbage")).andExpect(status().isUnauthorized()); }
    @Test void deactivatedUserIs401() throws Exception {
        String token=jwt.generateToken(user); user.setActivated(false);
        mvc.perform(get("/api/v1/faculties").header("Authorization","Bearer "+token)).andExpect(status().isUnauthorized());
    }
    @Test void deletedUserIs401() throws Exception {
        String token=jwt.generateToken(user);
        when(users.loadUserByUsername(user.getEmail())).thenThrow(new UsernameNotFoundException("missing"));
        mvc.perform(get("/api/v1/faculties").header("Authorization","Bearer "+token)).andExpect(status().isUnauthorized());
    }
    @Test void shortConfiguredJwtExpirationIsClampedAndAccepted() throws Exception {
        ReflectionTestUtils.setField(jwt,"jwtExpiration",-1000L);
        mvc.perform(get("/api/v1/faculties").header("Authorization","Bearer "+jwt.generateToken(user))).andExpect(status().isOk());
    }
}
